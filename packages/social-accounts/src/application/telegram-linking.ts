import {
  accountId,
  err,
  ok,
  parseHandle,
  type Clock,
  type Handle,
  type Result,
} from '@engagement-exchange/verification';
import type { AccountClaim } from '../domain/claim.ts';
import type { ClaimError } from '../domain/claim-error.ts';
import { claimId, type UserId } from '../domain/ids.ts';
import type { LinkCode, LinkRefusal, TelegramStart } from '../domain/telegram-link.ts';
import type { AccountClaimRepository } from '../ports/account-claim-repository.ts';
import type { IdGenerator } from '../ports/id-generator.ts';
import type { CodeGenerator, TelegramLinks } from '../ports/telegram-links.ts';

interface LinkingDeps {
  readonly links: TelegramLinks;
  readonly repository: AccountClaimRepository;
  readonly codes: CodeGenerator;
  readonly ids: IdGenerator;
  readonly clock: Clock;
  readonly policy: { readonly claimTtlMs: number; readonly maxAccountsPerPlatform: number };
}

export interface TelegramLinking {
  startLink(userId: UserId): Promise<Result<LinkCode, ClaimError>>;
  openLink(userId: UserId): Promise<LinkCode | undefined>;
  redeem(start: TelegramStart): Promise<Result<AccountClaim, LinkRefusal>>;
  nextOffset(): Promise<number>;
  skip(updateId: number): Promise<void>;
}

const handleFor = (start: TelegramStart): Handle | undefined => {
  for (const candidate of [start.username, start.telegramUserId]) {
    if (candidate === undefined) continue;
    const parsed = parseHandle('telegram', candidate);
    if (parsed.ok) return parsed.value;
  }
  return undefined;
};

export const telegramLinkingWith = (deps: LinkingDeps): TelegramLinking => ({
  startLink: async (userId) => {
    const now = deps.clock.now();
    const open = await deps.links.openCode(userId, now);
    if (open !== undefined) return ok(open);
    const limit = deps.policy.maxAccountsPerPlatform;
    if ((await deps.repository.countHeld(userId, 'telegram', now)) >= limit) {
      return err({ kind: 'claim_limit_reached', limit });
    }
    const code: LinkCode = {
      code: deps.codes.next(),
      userId,
      createdAt: now,
      expiresAt: now + deps.policy.claimTtlMs,
    };
    await deps.links.issue(code);
    return ok(code);
  },
  openLink: (userId) => deps.links.openCode(userId, deps.clock.now()),
  redeem: async (start) => {
    const handle = handleFor(start);
    if (handle === undefined) {
      await deps.links.skip(start.updateId);
      return err('code_unknown');
    }
    const now = deps.clock.now();
    return deps.links.redeem({
      start,
      now,
      maxHeld: deps.policy.maxAccountsPerPlatform,
      draft: (userId) => ({
        id: claimId(deps.ids.next()),
        userId,
        handle,
        accountId: accountId('telegram', start.telegramUserId, start.telegramUserId),
        eligibility: { eligible: true, results: [] },
        startedAt: now,
        ttlMs: deps.policy.claimTtlMs,
      }),
    });
  },
  nextOffset: () => deps.links.nextOffset(),
  skip: (updateId) => deps.links.skip(updateId),
});
