import type { Transaction } from '@engagement-exchange/ledger';
import { sql } from 'drizzle-orm';
import type { InvariantId } from '../../ports/reconciliation/invariant-store.ts';

export interface Seeded {
  readonly holdId: string;
  readonly targetId: string;
  readonly userId: string;
}

const entry = (tx: Transaction, key: string) =>
  tx.execute<{ id: string }>(sql`
    insert into ledger_entries (idempotency_key, kind, ref_type, ref_id, currency)
    values (${key}, 'corrupt', 'test', 'test', 'EGP') returning id`);

const account = (tx: Transaction, kind: string, userId: string) =>
  tx.execute(sql`
    insert into ledger_accounts (kind, owner_user_id, currency, tracked)
    values (${kind}, ${userId}, 'EGP', true) on conflict do nothing`);

export const corruptions: Record<
  InvariantId,
  (tx: Transaction, seeded: Seeded) => Promise<unknown>
> = {
  'I-1': async (tx) => {
    const { rows } = await entry(tx, `corrupt:${crypto.randomUUID()}`);
    return tx.execute(sql`
      insert into ledger_postings (entry_id, account_id, currency, amount)
      select ${rows[0]?.id ?? ''}::uuid, id, 'EGP', 1 from ledger_accounts
      where kind = 'provider_clearing' limit 1`);
  },
  'I-2': (tx, { userId }) =>
    tx.execute(sql`
      update ledger_accounts set balance = balance + 1
      where owner_user_id = ${userId} and kind = 'user_earnings_pending'`),
  'I-3': (tx, { targetId }) =>
    tx.execute(
      sql`update campaign_targets set slots_total = slots_total + 1 where id = ${targetId}`,
    ),
  'I-4': (tx, { holdId }) =>
    tx.execute(sql`update holds set reward_minor = reward_minor + 1 where id = ${holdId}`),
  'I-5': (tx, { targetId }) =>
    tx.execute(
      sql`update campaign_targets set slots_taken = slots_taken - 1 where id = ${targetId}`,
    ),
  'I-6': (tx, { holdId }) => entry(tx, `release:${holdId}`),
  'I-7': (tx, { userId }) =>
    tx.execute(sql`
      insert into payment_intents (user_id, amount_minor, provider, special_reference, state)
      values (${userId}, 100, 'paymob', gen_random_uuid(), 'paid')`),
  'I-8': (tx, { userId }) =>
    tx.execute(sql`
      with destination as (
        insert into payout_destinations (user_id, channel, destination, created_at)
        values (${userId}, 'vodafone_cash', gen_random_uuid()::text, now()) returning id
      )
      insert into payouts (user_id, amount_minor, currency, state, provider, client_reference,
        channel, destination_id, first_withdrawal)
      select ${userId}, 100, 'EGP', 'requested', 'manual', gen_random_uuid(), 'vodafone_cash',
        id, true from destination`),
  'I-9': async (tx, { userId }) => {
    await account(tx, 'user_wallet', userId);
    return tx.execute(sql`
      update ledger_accounts set balance = balance + 1
      where owner_user_id = ${userId} and kind = 'user_wallet'`);
  },
  'I-10': async (tx, { userId }) => {
    await account(tx, 'user_campaign', userId);
    await account(tx, 'user_earnings', userId);
    const { rows } = await entry(tx, `corrupt:${crypto.randomUUID()}`);
    return tx.execute(sql`
      insert into ledger_postings (entry_id, account_id, currency, amount)
      select ${rows[0]?.id ?? ''}::uuid, id, 'EGP',
        case when kind = 'user_campaign' then -1 else 1 end
      from ledger_accounts
      where owner_user_id = ${userId} and kind in ('user_campaign', 'user_earnings')`);
  },
};

export const withoutRules = async (tx: Transaction): Promise<void> => {
  await tx.execute(sql`set local session_replication_role = replica`);
};
