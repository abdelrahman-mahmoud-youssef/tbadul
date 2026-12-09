import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { campaignStates, type Campaign } from '../../domain/campaigns/campaign.ts';
import { canMove } from '../../domain/campaigns/transitions.ts';
import { campaignWorld, type CampaignWorld } from '../../testing/campaigns/in-memory-world.ts';
import { createCampaignWith, editCampaignWith, type TargetSpec } from './create-campaign.ts';
import { fundCampaignWith } from './fund-campaign.ts';
import { lifecycleWith } from './lifecycle.ts';
import { readCampaignsWith } from './read-campaigns.ts';

const advertiser = 'adv';
const stranger = 'other';
const follow: TargetSpec = {
  kind: 'follow',
  targetAccountId: 'acct',
  slots: 100,
  rewardMinor: 500n,
};

const wallet = { kind: 'user_campaign', userId: advertiser } as const;
const escrowOf = (id: string) => ({ kind: 'campaign_escrow', campaignId: id }) as const;

const topUp = (world: CampaignWorld, minor: bigint) =>
  world.ledger.postEntry({
    idempotencyKey: `topup:${String(minor)}:${String(Math.random())}`,
    kind: 'adjust',
    ref: { type: 'test', id: 'topup' },
    currency: 'EGP',
    postings: [
      { account: { kind: 'provider_clearing', provider: 'manual' }, minor: -minor },
      { account: wallet, minor },
    ],
  });

const balance = async (
  world: CampaignWorld,
  account: Parameters<CampaignWorld['ledger']['balanceOf']>[0],
) => (await world.ledger.balanceOf(account, 'EGP')).minor;

const draft = async (world: CampaignWorld, targets: readonly TargetSpec[] = [follow]) => {
  const created = await createCampaignWith(world.deps)({
    advertiserUserId: advertiser,
    platform: 'tiktok',
    title: 'campaign',
    endsAt: null,
    targets,
  });
  if (!created.ok) throw new Error('expected a draft');
  return created.value;
};

const funded = async (world: CampaignWorld, targets?: readonly TargetSpec[]): Promise<Campaign> => {
  const campaign = await draft(world, targets);
  await topUp(world, 1_000_000n);
  const result = await fundCampaignWith(world.deps)(campaign.id, advertiser);
  if (!result.ok) throw new Error('expected funding to succeed');
  return result.value;
};

describe('creating a campaign', () => {
  it('prices a target from the reward and the fee rule', async () => {
    const campaign = await draft(campaignWorld());

    expect(campaign.state).toBe('draft');
    expect(campaign.targets[0]).toMatchObject({ rewardMinor: 500n, feeMinor: 100n, slotsTaken: 0 });
  });

  it('charges the minimum fee on a small reward and uses the minimum reward by default', async () => {
    const campaign = await draft(campaignWorld(), [
      { kind: 'like', contentId: 'v', contentUrl: 'u', slots: 5 },
    ]);

    expect(campaign.targets[0]).toMatchObject({ rewardMinor: 25n, feeMinor: 100n });
  });

  it('refuses a reward below the minimum and an end date in the past', async () => {
    const world = campaignWorld();

    const result = await createCampaignWith(world.deps)({
      advertiserUserId: advertiser,
      platform: 'tiktok',
      title: 'campaign',
      endsAt: world.clock.now() - 1,
      targets: [{ ...follow, rewardMinor: 49n }],
    });

    expect(result).toEqual({
      ok: false,
      error: { kind: 'invalid', issues: ['targets.0.reward_below_minimum', 'ends_at_in_the_past'] },
    });
  });

  it('edits a draft and refuses to edit a funded campaign', async () => {
    const world = campaignWorld();
    const campaign = await draft(world);
    const edit = editCampaignWith(world.deps);

    const edited = await edit(campaign.id, advertiser, {
      title: 'renamed',
      targets: [{ ...follow, slots: 3 }],
    });
    await topUp(world, 1_000_000n);
    await fundCampaignWith(world.deps)(campaign.id, advertiser);
    const refused = await edit(campaign.id, advertiser, { title: 'again' });

    expect(edited).toMatchObject({
      ok: true,
      value: { title: 'renamed', targets: [{ slotsTotal: 3 }] },
    });
    expect(refused).toEqual({ ok: false, error: { kind: 'invalid_state', state: 'active' } });
  });

  it('answers not found for another advertiser exactly as for an unknown campaign', async () => {
    const world = campaignWorld();
    const campaign = await draft(world);

    const foreign = await readCampaignsWith(world.deps).get(campaign.id, stranger);
    const unknown = await readCampaignsWith(world.deps).get('missing', stranger);

    expect(foreign).toEqual(unknown);
    expect(foreign).toEqual({ ok: false, error: { kind: 'not_found' } });
  });
});

describe('funding a campaign', () => {
  it('moves the budget from the wallet to the escrow and activates the campaign', async () => {
    const world = campaignWorld();

    const campaign = await funded(world);

    expect(campaign).toMatchObject({ state: 'active', budgetMinor: 60_000n });
    expect(await balance(world, escrowOf(campaign.id))).toBe(60_000n);
    expect(await balance(world, wallet)).toBe(940_000n);
  });

  it('leaves nothing behind when the wallet cannot cover the budget', async () => {
    const world = campaignWorld();
    const campaign = await draft(world);
    await topUp(world, 59_999n);

    const result = await fundCampaignWith(world.deps)(campaign.id, advertiser);

    expect(result).toEqual({
      ok: false,
      error: { kind: 'insufficient_funds', requiredMinor: 60_000n, availableMinor: 59_999n },
    });
    expect(await balance(world, wallet)).toBe(59_999n);
    expect(world.campaigns.stored()[0]?.state).toBe('draft');
  });

  it('answers a repeated funding with the funded campaign and posts once', async () => {
    const world = campaignWorld();
    const campaign = await funded(world);

    const again = await fundCampaignWith(world.deps)(campaign.id, advertiser);

    expect(again).toMatchObject({ ok: true, value: { id: campaign.id, state: 'active' } });
    expect(await balance(world, escrowOf(campaign.id))).toBe(60_000n);
  });

  it('refuses to fund a campaign whose end date has passed', async () => {
    const world = campaignWorld();
    const created = await createCampaignWith(world.deps)({
      advertiserUserId: advertiser,
      platform: 'tiktok',
      title: 'campaign',
      endsAt: world.clock.now() + 1000,
      targets: [follow],
    });
    if (!created.ok) throw new Error('expected a draft');
    await topUp(world, 100_000n);
    world.clock.advance(2000);

    const result = await fundCampaignWith(world.deps)(created.value.id, advertiser);

    expect(result).toEqual({ ok: false, error: { kind: 'ended' } });
  });
});

describe('the campaign lifecycle', () => {
  it('pauses and resumes, and discards only a draft', async () => {
    const world = campaignWorld();
    const lifecycle = lifecycleWith(world.deps);
    const campaign = await funded(world);

    const paused = await lifecycle.pause(campaign.id, advertiser);
    const resumed = await lifecycle.resume(campaign.id, advertiser);
    const discarded = await lifecycle.discard(campaign.id, advertiser);

    expect(paused).toMatchObject({ ok: true, value: { state: 'paused' } });
    expect(resumed).toMatchObject({ ok: true, value: { state: 'active' } });
    expect(discarded).toEqual({ ok: false, error: { kind: 'invalid_state', state: 'active' } });
  });

  it('refunds the open capacity on cancel and closes at once when nothing is in flight', async () => {
    const world = campaignWorld();
    const lifecycle = lifecycleWith(world.deps);
    const campaign = await funded(world);

    const cancelled = await lifecycle.cancel(campaign.id, advertiser);

    expect(cancelled).toMatchObject({
      ok: true,
      value: { refundedMinor: 60_000n, campaign: { state: 'cancelled' } },
    });
    expect(await balance(world, wallet)).toBe(1_000_000n);
    expect(await balance(world, escrowOf(campaign.id))).toBe(0n);
  });

  it('keeps a cancelling campaign open while a reservation is in flight, then sweeps the rest', async () => {
    const world = campaignWorld();
    const lifecycle = lifecycleWith(world.deps);
    const campaign = await funded(world);
    const target = campaign.targets[0];
    world.campaigns.takeSlot(target?.id ?? '');
    world.open.reserved = 1;

    const cancelled = await lifecycle.cancel(campaign.id, advertiser);
    const early = await lifecycle.close(campaign.id);
    world.open.reserved = 0;
    const closed = await lifecycle.close(campaign.id);

    expect(cancelled).toMatchObject({
      ok: true,
      value: { refundedMinor: 59_400n, campaign: { state: 'cancelling' } },
    });
    expect(early).toMatchObject({ ok: true, value: { state: 'cancelling' } });
    expect(closed).toMatchObject({ ok: true, value: { state: 'cancelled' } });
    expect(await balance(world, escrowOf(campaign.id))).toBe(0n);
    expect(await balance(world, wallet)).toBe(1_000_000n);
  });

  it('never loses or creates money on cancel for any pattern of taken slots', async () => {
    await fc.assert(
      fc.asyncProperty(
        fc.array(fc.tuple(fc.integer({ min: 1, max: 20 }), fc.nat(20)), {
          minLength: 1,
          maxLength: 4,
        }),
        async (shape) => {
          const world = campaignWorld();
          const campaign = await funded(
            world,
            shape.map(([slots], index) => ({
              kind: 'follow' as const,
              targetAccountId: `a${String(index)}`,
              slots,
            })),
          );
          for (const [index, [slots, taken]] of shape.entries()) {
            for (let count = 0; count < Math.min(slots, taken); count += 1) {
              world.campaigns.takeSlot(campaign.targets[index]?.id ?? '');
            }
          }
          world.open.reserved = 1;
          const before = await balance(world, wallet);

          const result = await lifecycleWith(world.deps).cancel(campaign.id, advertiser);

          if (!result.ok) throw new Error('expected cancel to succeed');
          const escrow = await balance(world, escrowOf(campaign.id));
          const kept = result.value.campaign.targets.reduce(
            (sum, target) =>
              sum + BigInt(target.slotsTaken) * (target.rewardMinor + target.feeMinor),
            0n,
          );
          expect(escrow).toBe(kept);
          expect((await balance(world, wallet)) + escrow).toBe(
            before + (campaign.budgetMinor ?? 0n),
          );
          expect(result.value.campaign.targets.every((t) => t.slotsTotal === t.slotsTaken)).toBe(
            true,
          );
        },
      ),
    );
  });

  it('completes when every slot is taken and nothing is in flight', async () => {
    const world = campaignWorld();
    const lifecycle = lifecycleWith(world.deps);
    const campaign = await funded(world, [{ ...follow, slots: 1 }]);

    const early = await lifecycle.complete(campaign.id);
    world.campaigns.takeSlot(campaign.targets[0]?.id ?? '');
    const done = await lifecycle.complete(campaign.id);

    expect(early).toMatchObject({ ok: false });
    expect(done).toMatchObject({ ok: true, value: { state: 'completed' } });
  });

  it('cancels campaigns whose end date has passed', async () => {
    const world = campaignWorld();
    const lifecycle = lifecycleWith(world.deps);
    const created = await createCampaignWith(world.deps)({
      advertiserUserId: advertiser,
      platform: 'tiktok',
      title: 'campaign',
      endsAt: world.clock.now() + 1000,
      targets: [follow],
    });
    if (!created.ok) throw new Error('expected a draft');
    await topUp(world, 100_000n);
    await fundCampaignWith(world.deps)(created.value.id, advertiser);
    world.clock.advance(1000);

    const count = await lifecycle.endDue(10);

    expect(count).toBe(1);
    expect(world.campaigns.stored()[0]?.state).toBe('cancelled');
  });

  it('suspends and lifts on an admin action without a refund', async () => {
    const world = campaignWorld();
    const lifecycle = lifecycleWith(world.deps);
    const campaign = await funded(world);

    const suspended = await lifecycle.suspend(campaign.id, 'spam');
    const lifted = await lifecycle.lift(campaign.id);

    expect(suspended).toMatchObject({
      ok: true,
      value: { state: 'suspended', suspendedReason: 'spam' },
    });
    expect(lifted).toMatchObject({ ok: true, value: { state: 'active', suspendedReason: null } });
    expect(await balance(world, escrowOf(campaign.id))).toBe(60_000n);
  });
});

describe('the campaign state table', () => {
  const legal = [
    ['draft', 'active'],
    ['draft', 'cancelled'],
    ['active', 'paused'],
    ['active', 'cancelling'],
    ['active', 'completed'],
    ['active', 'suspended'],
    ['paused', 'active'],
    ['paused', 'cancelling'],
    ['paused', 'suspended'],
    ['suspended', 'active'],
    ['suspended', 'cancelling'],
    ['cancelling', 'cancelled'],
  ];

  it.each(campaignStates.flatMap((from) => campaignStates.map((to) => [from, to] as const)))(
    '%s to %s',
    (from, to) => {
      expect(canMove(from, to)).toBe(legal.some(([a, b]) => a === from && b === to));
    },
  );
});
