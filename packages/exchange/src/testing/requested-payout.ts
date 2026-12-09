import type { Executor } from '@engagement-exchange/ledger';
import { sql } from 'drizzle-orm';

export const insertRequestedPayout = async (
  db: Executor,
  userId: string,
  amountMinor: bigint,
): Promise<string> => {
  const { rows } = await db.execute<{ id: string }>(sql`
    with destination as (
      insert into payout_destinations (user_id, channel, destination, created_at)
      values (${userId}, 'vodafone_cash', gen_random_uuid()::text, now()) returning id
    )
    insert into payouts (user_id, amount_minor, currency, state, provider, client_reference,
      channel, destination_id, first_withdrawal)
    select ${userId}, ${amountMinor}, 'EGP', 'requested', 'manual', gen_random_uuid(),
      'vodafone_cash', id, true from destination
    returning id`);
  return rows[0]?.id ?? '';
};
