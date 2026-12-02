import type { Database } from '@engagement-exchange/db';
import { drizzleLedger, type Transaction } from '@engagement-exchange/ledger';
import type { Notifier } from '../ports/notifications/notifier.ts';
import type { Transactional, UnitOfWork } from '../ports/unit-of-work.ts';
import { silentNotifier } from './notifications/drizzle-notifications.ts';

export const drizzleUnitOfWork = <Scope>(
  db: Database,
  scopeOf: (tx: Transaction) => Scope,
  notifierOf: (tx: Transaction) => Notifier = () => silentNotifier,
): UnitOfWork<Scope> => ({
  run: <Result>(work: (scope: Scope & Transactional) => Promise<Result>) =>
    db.transaction((tx) =>
      work({ ...scopeOf(tx), ledger: drizzleLedger(tx), notifier: notifierOf(tx) }),
    ),
});
