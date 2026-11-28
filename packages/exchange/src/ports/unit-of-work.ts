import type { Ledger } from '@engagement-exchange/ledger';

export interface UnitOfWork<Scope> {
  run<Result>(
    work: (scope: Scope & { readonly ledger: Ledger }) => Promise<Result>,
  ): Promise<Result>;
}
