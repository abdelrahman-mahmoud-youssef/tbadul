import { err, ok, type Result } from '@engagement-exchange/verification';
import { openCapacityOf, type Campaign } from '../../domain/campaigns/campaign.ts';
import {
  beginCancel,
  complete,
  discard,
  lift,
  pause,
  resume,
  suspend,
} from '../../domain/campaigns/transitions.ts';
import { campaignBalanceOf } from '../../domain/wallet/wallets.ts';
import type { CampaignDeps, CampaignError } from './deps.ts';
import { closeWhenIdle, owned, sweepEscrow, transitioned } from './settle.ts';

export interface Cancelled {
  readonly campaign: Campaign;
  readonly refundedMinor: bigint;
}

type Outcome<T> = Promise<Result<T, CampaignError>>;

export const lifecycleWith = (deps: CampaignDeps) => {
  const change = (
    id: string,
    owner: string | undefined,
    transition: (campaign: Campaign, now: number) => ReturnType<typeof discard>,
  ): Outcome<Campaign> =>
    deps.unitOfWork.run(async (scope) => {
      const found = await owned(scope, id, owner);
      if (!found.ok) return found;
      const next = transitioned(transition(found.value, deps.clock.now()));
      return next.ok ? ok(await scope.campaigns.save(next.value)) : next;
    });

  const cancel = (id: string, owner: string | undefined): Outcome<Cancelled> =>
    deps.unitOfWork.run(async (scope) => {
      const found = await owned(scope, id, owner);
      if (!found.ok) return found;
      const cancelling = transitioned(beginCancel(found.value));
      if (!cancelling.ok) return cancelling;
      const refundedMinor = openCapacityOf(found.value.targets);
      if (refundedMinor > 0n) {
        await scope.ledger.postEntry({
          idempotencyKey: `cancel_refund:${id}`,
          kind: 'cancel_refund',
          ref: { type: 'campaign', id },
          currency: found.value.currency,
          postings: [
            { account: { kind: 'campaign_escrow', campaignId: id }, minor: -refundedMinor },
            {
              account: campaignBalanceOf(found.value.advertiserUserId),
              minor: refundedMinor,
            },
          ],
        });
      }
      const saved = await scope.campaigns.save(cancelling.value);
      return ok({ campaign: await closeWhenIdle(scope, saved, deps.clock.now()), refundedMinor });
    });

  return {
    discard: (id: string, owner: string) => change(id, owner, discard),
    pause: (id: string, owner: string) => change(id, owner, pause),
    resume: (id: string, owner: string) => change(id, owner, resume),
    suspend: (id: string, reason: string): Outcome<Campaign> =>
      deps.unitOfWork.run(async (scope) => {
        const found = await owned(scope, id, undefined);
        if (!found.ok) return found;
        const now = deps.clock.now();
        const next = transitioned(suspend(found.value, reason));
        if (!next.ok) return next;
        await scope.notifier.notify({
          userId: found.value.advertiserUserId,
          kind: 'campaign_suspended',
          key: `suspend:${id}:${String(now)}`,
          reason,
          subjectId: id,
          title: found.value.title,
        });
        return ok(await scope.campaigns.save(next.value));
      }),
    lift: (id: string) => change(id, undefined, lift),
    cancel,
    cancelAsAdmin: (id: string) => cancel(id, undefined),
    close: (id: string): Outcome<Campaign> =>
      deps.unitOfWork.run(async (scope) => {
        const found = await owned(scope, id, undefined);
        if (!found.ok) return found;
        return found.value.state === 'cancelling'
          ? ok(await closeWhenIdle(scope, found.value, deps.clock.now()))
          : err({ kind: 'invalid_state', state: found.value.state });
      }),
    complete: (id: string): Outcome<Campaign> =>
      deps.unitOfWork.run(async (scope) => {
        const found = await owned(scope, id, undefined);
        if (!found.ok) return found;
        const completed = transitioned(complete(found.value));
        if (!completed.ok) return completed;
        const open = await scope.activity.open(id);
        if (open.reserved + open.holding > 0) {
          return err({ kind: 'invalid_state', state: found.value.state });
        }
        await sweepEscrow(scope, found.value);
        await scope.notifier.notify({
          userId: found.value.advertiserUserId,
          kind: 'campaign_completed',
          key: `campaign_completed:${id}`,
          subjectId: id,
          title: found.value.title,
        });
        return ok(await scope.campaigns.save(completed.value));
      }),
    endDue: async (limit: number): Promise<number> => {
      const ids = await deps.unitOfWork.run(({ campaigns }) =>
        campaigns.endedBefore(deps.clock.now(), limit),
      );
      const results = await Promise.all(ids.map((id) => cancel(id, undefined)));
      return results.filter((result) => result.ok).length;
    },
  };
};
