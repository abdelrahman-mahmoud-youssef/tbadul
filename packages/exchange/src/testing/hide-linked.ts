import { linkedAccounts } from '@engagement-exchange/db';
import type { Executor } from '@engagement-exchange/ledger';
import { eq } from 'drizzle-orm';

export const hideLinked = async (db: Executor, claimId: string): Promise<void> => {
  await db
    .update(linkedAccounts)
    .set({ hiddenAt: new Date() })
    .where(eq(linkedAccounts.claimId, claimId));
};
