import type { Result } from '@engagement-exchange/verification';
import type { AccountClaim, ClaimDraft } from '../domain/claim.ts';
import type { UserId } from '../domain/ids.ts';
import type { LinkCode, LinkRefusal, TelegramStart } from '../domain/telegram-link.ts';

interface Redemption {
  readonly start: TelegramStart;
  readonly draft: (userId: UserId) => ClaimDraft;
  readonly now: number;
  readonly maxHeld: number;
}

export interface TelegramLinks {
  openCode(userId: UserId, now: number): Promise<LinkCode | undefined>;
  issue(code: LinkCode): Promise<void>;
  redeem(redemption: Redemption): Promise<Result<AccountClaim, LinkRefusal>>;
  nextOffset(): Promise<number>;
  skip(updateId: number): Promise<void>;
}

export interface CodeGenerator {
  next(): string;
}
