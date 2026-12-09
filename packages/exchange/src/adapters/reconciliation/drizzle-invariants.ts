import { invariantRuns } from '@engagement-exchange/db';
import type { Executor } from '@engagement-exchange/ledger';
import { sql, type SQL } from 'drizzle-orm';
import {
  invariantIds,
  type InvariantId,
  type InvariantRun,
  type InvariantStore,
} from '../../ports/reconciliation/invariant-store.ts';

const balances = (...kinds: string[]) => sql`
  select a.id, a.owner_user_id, a.campaign_id, a.provider, coalesce(sum(p.amount), 0) as balance
  from ledger_accounts a
  left join ledger_postings p on p.account_id = a.id
  where a.kind in (${sql.join(
    kinds.map((kind) => sql`${kind}`),
    sql`, `,
  )})
  group by a.id`;

const queries: Record<InvariantId, SQL> = {
  'I-1': sql`
    select currency as subject from ledger_postings
    group by currency having sum(amount) <> 0`,
  'I-2': sql`
    select a.id::text as subject
    from ledger_accounts a
    left join ledger_postings p on p.account_id = a.id
    where a.tracked
    group by a.id, a.balance
    having a.balance < 0 or a.balance <> coalesce(sum(p.amount), 0)`,
  'I-3': sql`
    with owed as (
      select t.campaign_id,
        sum((t.reward_minor + t.fee_minor) * (t.slots_total - t.slots_taken)) as open_value,
        sum(
          (t.reward_minor + t.fee_minor)
            * (select count(*) from reservations r where r.target_id = t.id and r.state = 'reserved')
          + t.fee_minor
            * (select count(*) from holds h where h.target_id = t.id and h.state = 'holding')
        ) as live_value
      from campaign_targets t
      group by t.campaign_id
    ),
    escrow as (${balances('campaign_escrow')})
    select c.id::text as subject
    from campaigns c
    left join owed o on o.campaign_id = c.id
    left join escrow e on e.campaign_id = c.id
    where case
      when c.state in ('active', 'paused', 'suspended')
        then coalesce(e.balance, 0) <> coalesce(o.open_value, 0) + coalesce(o.live_value, 0)
      when c.state = 'cancelling' then coalesce(e.balance, 0) < coalesce(o.live_value, 0)
      else coalesce(e.balance, 0) <> 0
    end`,
  'I-4': sql`
    with pending as (
      select owner_user_id, sum(balance) as balance
      from (${balances('user_pending', 'user_earnings_pending')}) b
      group by owner_user_id
    ),
    held as (
      select user_id, sum(reward_minor) as total from holds where state = 'holding' group by user_id
    )
    select coalesce(p.owner_user_id, h.user_id)::text as subject
    from pending p
    full join held h on h.user_id = p.owner_user_id
    where coalesce(p.balance, 0) <> coalesce(h.total, 0)`,
  'I-5': sql`
    select t.id::text as subject
    from campaign_targets t
    where t.slots_taken <> (
      select count(*) from reservations r
      where r.target_id = t.id and r.state in ('reserved', 'held', 'released')
    )`,
  'I-6': sql`
    select h.id::text as subject
    from holds h
    where (select count(*) from ledger_entries e
           where e.idempotency_key = 'complete:' || h.reservation_id::text)
          <> (case when h.reward_minor > 0 then 1 else 0 end)
       or (select count(*) from ledger_entries e where e.idempotency_key = 'release:' || h.id::text)
          <> (case when h.state = 'released' and h.reward_minor + h.fee_minor > 0 then 1 else 0 end)
       or (select count(*) from ledger_entries e where e.idempotency_key = 'reverse:' || h.id::text)
          <> (case when h.state = 'reversed' and h.reward_minor > 0 then 1 else 0 end)`,
  'I-7': sql`
    with held as (
      select provider, -sum(balance) as total from (${balances('provider_clearing')}) b group by provider
    ),
    entered as (
      select provider, sum(amount_minor) as total from payment_intents
      where state = 'paid' group by provider
    ),
    paid_out as (
      select provider, sum(amount_minor) as total from payouts
      where state = 'settled' group by provider
    ),
    adjusted as (
      select 'manual' as provider, sum(p.amount) as total
      from ledger_entries e
      join ledger_postings p on p.entry_id = e.id
      join ledger_accounts a on a.id = p.account_id
      where e.kind = 'adjust' and a.kind <> 'provider_clearing'
    ),
    providers as (
      select provider from held union select provider from entered
      union select provider from paid_out union select provider from adjusted
    )
    select pr.provider as subject
    from providers pr
    left join held h on h.provider = pr.provider
    left join entered en on en.provider = pr.provider
    left join paid_out po on po.provider = pr.provider
    left join adjusted ad on ad.provider = pr.provider
    where coalesce(h.total, 0)
      <> coalesce(en.total, 0) + coalesce(ad.total, 0) - coalesce(po.total, 0)`,
  'I-8': sql`
    with in_flight as (${balances('payout_in_flight')}),
    requested as (
      select user_id, sum(amount_minor) as total from payouts
      where state = 'requested' group by user_id
    )
    select coalesce(f.owner_user_id, r.user_id)::text as subject
    from in_flight f
    full join requested r on r.user_id = f.owner_user_id
    where coalesce(f.balance, 0) <> coalesce(r.total, 0)`,
  'I-9': sql`
    select a.owner_user_id::text as subject
    from ledger_accounts a
    where a.kind in ('user_wallet', 'user_pending') and a.balance <> 0`,
  'I-10': sql`
    select e.id::text as subject
    from ledger_entries e
    where (
      exists (
        select 1 from ledger_postings p join ledger_accounts a on a.id = p.account_id
        where p.entry_id = e.id and a.kind = 'user_campaign' and p.amount < 0
      )
      and exists (
        select 1 from ledger_postings p join ledger_accounts a on a.id = p.account_id
        where p.entry_id = e.id and a.kind in ('user_earnings', 'user_earnings_pending')
          and p.amount > 0
      )
    )
    or (
      e.kind = 'complete' and exists (
        select 1
        from ledger_postings p
        join ledger_accounts a on a.id = p.account_id
        join ledger_postings q on q.entry_id = e.id
        join ledger_accounts escrow on escrow.id = q.account_id and escrow.kind = 'campaign_escrow'
        join campaigns c on c.id = escrow.campaign_id
        where p.entry_id = e.id and p.amount > 0
          and a.kind in ('user_pending', 'user_earnings_pending')
          and a.owner_user_id = c.advertiser_user_id
      )
    )`,
};

const sampleSize = 20;

export const drizzleInvariants = (db: Executor): InvariantStore => ({
  check: async () => {
    const results = [];
    for (const id of invariantIds) {
      const { rows } = await db.execute<{ subject: string }>(queries[id]);
      results.push({
        id,
        violations: rows.length,
        sample: rows.slice(0, sampleSize).map((row) => row.subject),
      });
    }
    return results;
  },

  record: async (at: number, run: InvariantRun) => {
    await db.insert(invariantRuns).values({ at: new Date(at), results: run });
  },
});
