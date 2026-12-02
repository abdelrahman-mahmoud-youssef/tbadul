import type { Ledger } from '@engagement-exchange/ledger';
import type { Notifier } from './notifications/notifier.ts';

export interface Transactional {
  readonly ledger: Ledger;
  readonly notifier: Notifier;
}

export interface UnitOfWork<Scope> {
  run<Result>(work: (scope: Scope & Transactional) => Promise<Result>): Promise<Result>;
}
