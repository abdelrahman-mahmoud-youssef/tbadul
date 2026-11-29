import type { Database } from '@engagement-exchange/db';
import { drizzleLedger, type Ledger, type Transaction } from '@engagement-exchange/ledger';
import type { UnitOfWork } from '../ports/unit-of-work.ts';

export const drizzleUnitOfWork = <Scope>(
  db: Database,
  scopeOf: (tx: Transaction) => Scope,
): UnitOfWork<Scope> => ({
  run: <Result>(work: (scope: Scope & { readonly ledger: Ledger }) => Promise<Result>) =>
    db.transaction((tx) => work({ ...scopeOf(tx), ledger: drizzleLedger(tx) })),
});
