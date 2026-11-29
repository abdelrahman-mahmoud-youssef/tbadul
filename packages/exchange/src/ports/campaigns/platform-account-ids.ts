import type { AccountId, Handle } from '@engagement-exchange/verification';

export interface PlatformAccountIds {
  idOf(account: AccountId, handle: Handle): Promise<string>;
}
