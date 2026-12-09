import { randomUUID } from 'node:crypto';
import {
  auth_users,
  createDatabase,
  platformAccounts,
  type Database,
  type DatabaseClient,
} from '@engagement-exchange/db';
import { providedDatabaseUrl } from '@engagement-exchange/db/testing';
import { drizzleLedger, type AccountRef } from '@engagement-exchange/ledger';
import { manualClock } from '@engagement-exchange/verification/testing';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { CampaignDeps } from './application/campaigns/deps.ts';
import { createCampaignWith, type TargetSpec } from './application/campaigns/create-campaign.ts';
import { fundCampaignWith } from './application/campaigns/fund-campaign.ts';
import { lifecycleWith } from './application/campaigns/lifecycle.ts';
import type { CampaignScope } from './ports/campaigns/campaign-repository.ts';
import { drizzleUnitOfWork } from './adapters/drizzle-unit-of-work.ts';
import {
  drizzleCampaignActivity,
  drizzleCampaignRepository,
} from './adapters/campaigns/drizzle-campaign-repository.ts';

const databaseUrl = providedDatabaseUrl();

describe.skipIf(databaseUrl === null)('campaigns on PostgreSQL', () => {
  let client: DatabaseClient;
  let db: Database;
  let deps: CampaignDeps;
  const clock = manualClock(Date.UTC(2026, 0, 1));

  const scopeOf = (tx: Parameters<Parameters<Database['transaction']>[0]>[0]): CampaignScope => ({
    campaigns: drizzleCampaignRepository(tx),
    activity: drizzleCampaignActivity(tx),
  });

  beforeAll(() => {
    client = createDatabase(databaseUrl ?? '');
    db = client.db;
    deps = {
      unitOfWork: drizzleUnitOfWork(db, scopeOf),
      clock,
      pricing: {
        feeRateBps: 2000n,
        feeMinMinor: 100n,
        rewardMinMinor: { follow: 50n, like: 25n, comment: 100n },
      },
    };
  });

  afterAll(async () => {
    await client.close();
  });

  const advertiser = async (funds: bigint): Promise<{ id: string; wallet: AccountRef }> => {
    const [user] = await db
      .insert(auth_users)
      .values({ name: 'adv', email: `${randomUUID()}@example.test`, updatedAt: new Date() })
      .returning({ id: auth_users.id });
    const id = user?.id ?? '';
    const wallet: AccountRef = { kind: 'user_campaign', userId: id };
    await drizzleLedger(db).postEntry({
      idempotencyKey: randomUUID(),
      kind: 'adjust',
      ref: { type: 'test', id },
      currency: 'EGP',
      postings: [
        { account: { kind: 'provider_clearing', provider: 'manual' }, minor: -funds },
        { account: wallet, minor: funds },
      ],
    });
    return { id, wallet };
  };

  const targetSpec = async (slots = 100): Promise<TargetSpec> => {
    const [account] = await db
      .insert(platformAccounts)
      .values({ platform: 'tiktok', externalId: randomUUID() })
      .returning({ id: platformAccounts.id });
    return { kind: 'follow', targetAccountId: account?.id ?? '', slots, rewardMinor: 500n };
  };

  const draft = async (owner: string, slots?: number) => {
    const created = await createCampaignWith(deps)({
      advertiserUserId: owner,
      platform: 'tiktok',
      title: 'campaign',
      endsAt: null,
      targets: [await targetSpec(slots)],
    });
    if (!created.ok) throw new Error('expected a draft');
    return created.value;
  };

  const balance = async (account: AccountRef) =>
    (await drizzleLedger(db).balanceOf(account, 'EGP')).minor;

  it('creates a draft with its priced targets and reads it back', async () => {
    const owner = await advertiser(0n);

    const campaign = await draft(owner.id);

    expect(campaign).toMatchObject({ state: 'draft', version: 0 });
    expect(campaign.targets).toMatchObject([{ rewardMinor: 500n, feeMinor: 100n, slotsTaken: 0 }]);
  });

  it('funds a campaign: the wallet drops, the escrow holds the budget, the state is active', async () => {
    const owner = await advertiser(100_000n);
    const campaign = await draft(owner.id);

    const result = await fundCampaignWith(deps)(campaign.id, owner.id);

    expect(result).toMatchObject({ ok: true, value: { state: 'active', budgetMinor: 60_000n } });
    expect(await balance(owner.wallet)).toBe(40_000n);
    expect(await balance({ kind: 'campaign_escrow', campaignId: campaign.id })).toBe(60_000n);
  });

  it('leaves the campaign a draft when the wallet cannot pay', async () => {
    const owner = await advertiser(59_999n);
    const campaign = await draft(owner.id);

    const result = await fundCampaignWith(deps)(campaign.id, owner.id);

    expect(result).toEqual({
      ok: false,
      error: { kind: 'insufficient_funds', requiredMinor: 60_000n, availableMinor: 59_999n },
    });
    expect(await balance(owner.wallet)).toBe(59_999n);
    const stored = await drizzleCampaignRepository(db).find(campaign.id);
    expect(stored?.state).toBe('draft');
  });

  it('posts once when funding is double clicked', async () => {
    const owner = await advertiser(200_000n);
    const campaign = await draft(owner.id);

    const results = await Promise.all([
      fundCampaignWith(deps)(campaign.id, owner.id),
      fundCampaignWith(deps)(campaign.id, owner.id),
    ]);

    expect(results.filter((result) => result.ok)).toHaveLength(2);
    expect(await balance({ kind: 'campaign_escrow', campaignId: campaign.id })).toBe(60_000n);
    expect(await balance(owner.wallet)).toBe(140_000n);
  });

  it('rolls the ledger entry back when the state write fails after it', async () => {
    const owner = await advertiser(100_000n);
    const campaign = await draft(owner.id);
    const failing: CampaignDeps = {
      ...deps,
      unitOfWork: drizzleUnitOfWork(db, (tx) => ({
        ...scopeOf(tx),
        campaigns: {
          ...drizzleCampaignRepository(tx),
          save: () => Promise.reject(new Error('crash after the ledger write')),
        },
      })),
    };

    await expect(fundCampaignWith(failing)(campaign.id, owner.id)).rejects.toThrow('crash');

    expect(await balance(owner.wallet)).toBe(100_000n);
    expect(await balance({ kind: 'campaign_escrow', campaignId: campaign.id })).toBe(0n);
    expect((await drizzleCampaignRepository(db).find(campaign.id))?.state).toBe('draft');
    expect(await fundCampaignWith(deps)(campaign.id, owner.id)).toMatchObject({ ok: true });
  });

  it('cancels, refunds the open capacity, sweeps and closes with the wallet whole again', async () => {
    const owner = await advertiser(100_000n);
    const campaign = await draft(owner.id);
    await fundCampaignWith(deps)(campaign.id, owner.id);

    const result = await lifecycleWith(deps).cancel(campaign.id, owner.id);

    expect(result).toMatchObject({
      ok: true,
      value: { refundedMinor: 60_000n, campaign: { state: 'cancelled' } },
    });
    expect(await balance(owner.wallet)).toBe(100_000n);
    expect(await balance({ kind: 'campaign_escrow', campaignId: campaign.id })).toBe(0n);
  });

  it('refuses a state the database does not allow even if the application is wrong', async () => {
    const owner = await advertiser(0n);
    const campaign = await draft(owner.id);

    const saved = drizzleCampaignRepository(db).save({ ...campaign, state: 'completed' });

    await expect(saved).rejects.toThrow();
  });

  it('lists a campaign page by advertiser, newest first', async () => {
    const owner = await advertiser(0n);
    const first = await draft(owner.id);
    const second = await draft(owner.id);

    const page = await drizzleCampaignRepository(db).list({
      advertiserUserId: owner.id,
      limit: 10,
    });

    expect(page.map((campaign) => campaign.id)).toEqual([second.id, first.id]);
  });
});
