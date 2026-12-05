import {
  err,
  ok,
  parseContentId,
  parseHandle,
  type Platform,
  type Result,
} from '@engagement-exchange/verification';
import type { PlatformAccountIds } from '../../ports/campaigns/platform-account-ids.ts';
import type { ExchangeVerifier } from '../../ports/verifier.ts';
import type { TargetSpec } from './create-campaign.ts';

export type TargetRequest = { readonly slots: number; readonly rewardMinor?: bigint } & (
  | { readonly kind: 'follow'; readonly account: string }
  | { readonly kind: 'like' | 'comment'; readonly url: string }
);

export interface ResolveDeps {
  readonly verifier: ExchangeVerifier;
  readonly accounts: PlatformAccountIds;
}

export type ResolveError =
  | { readonly kind: 'invalid'; readonly issues: readonly string[] }
  | { readonly kind: 'content_invalid'; readonly reason: string }
  | { readonly kind: 'source_unavailable' };

const resolveOne = async (
  deps: ResolveDeps,
  platform: Platform,
  request: TargetRequest,
  index: number,
): Promise<Result<TargetSpec, ResolveError>> => {
  const priced = {
    slots: request.slots,
    ...(request.rewardMinor !== undefined && { rewardMinor: request.rewardMinor }),
  };
  if (request.kind !== 'follow') {
    const content = parseContentId(platform, request.url);
    if (!content.ok) return err({ kind: 'content_invalid', reason: content.error.reason });
    return ok({
      ...priced,
      kind: request.kind,
      contentId: content.value.value,
      contentUrl: request.url,
    });
  }
  const handle = parseHandle(platform, request.account);
  if (!handle.ok)
    return err({ kind: 'invalid', issues: [`targets.${String(index)}.invalid_account`] });
  const needsOurAdmin = handle.value.platform === 'telegram';
  const profile = await deps.verifier.verify(
    { kind: 'profile', subject: handle.value },
    needsOurAdmin ? { maxAgeMs: 0 } : {},
  );
  switch (profile.outcome) {
    case 'verified':
      if (needsOurAdmin && profile.evidence.managedByUs !== true) {
        return err({
          kind: 'invalid',
          issues: [`targets.${String(index)}.telegram_bot_not_admin`],
        });
      }
      return ok({
        ...priced,
        kind: 'follow',
        targetAccountId: await deps.accounts.idOf(profile.evidence.accountId, handle.value),
      });
    case 'source_error':
      return err({ kind: 'source_unavailable' });
    default:
      return err({
        kind: 'invalid',
        issues: [`targets.${String(index)}.account_${profile.outcome}`],
      });
  }
};

export const resolveTargetsWith =
  (deps: ResolveDeps) =>
  async (
    platform: Platform,
    requests: readonly TargetRequest[],
  ): Promise<Result<readonly TargetSpec[], ResolveError>> => {
    const specs: TargetSpec[] = [];
    for (const [index, request] of requests.entries()) {
      const resolved = await resolveOne(deps, platform, request, index);
      if (!resolved.ok) return resolved;
      specs.push(resolved.value);
    }
    return ok(specs);
  };
