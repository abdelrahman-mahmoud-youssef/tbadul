import { randomUUID } from 'node:crypto';
import { expect, test, type APIRequestContext, type Browser, type Page } from '@playwright/test';
import messages from '../messages/ar.json' with { type: 'json' };
import { control, ensurePool, poolHandle, tick } from './control';
import { webOrigin } from './origins';
import { signInAs } from './session';

test.describe.configure({ mode: 'serial' });

const day = 86_400_000;
const headers = { origin: webOrigin };

interface Person {
  readonly page: Page;
  readonly request: APIRequestContext;
  readonly email: string;
}

const person = async (browser: Browser): Promise<Person> => {
  const context = await browser.newContext({ locale: 'ar' });
  const page = await context.newPage();
  const email = await signInAs(page.request, 'user');
  return { page, request: page.request, email };
};

const advertiser = async (
  browser: Browser,
  credit = '100000',
  wallet: 'campaign' | 'earnings' = 'campaign',
): Promise<Person> => {
  const someone = await person(browser);
  await control('/credit', { email: someone.email, amountMinor: credit, wallet });
  return someone;
};

const performer = async (browser: Browser): Promise<Person & { readonly handle: string }> => {
  const someone = await person(browser);
  const handle = `performer_${randomUUID().slice(0, 8)}`;
  await ensurePool();
  const started = await someone.request.post('/api/claims', {
    headers,
    data: { platform: 'tiktok', account: handle },
  });
  expect(started.status()).toBe(201);
  const { claim } = (await started.json()) as {
    claim: { id: string; verificationAccount?: { handle: string } };
  };
  await control('/follows', {
    performer: handle,
    target: claim.verificationAccount?.handle ?? poolHandle,
  });
  await control('/clock/advance', { ms: 30_000 });
  const verified = await someone.request.post(`/api/claims/${claim.id}/verify`, { headers });
  expect(verified.ok()).toBe(true);
  return { ...someone, handle };
};

const balanceOf = async (
  someone: Person,
  wallet: 'campaign' | 'earnings' | 'pending',
): Promise<string> => {
  const reply = await someone.request.get('/api/wallet');
  const body = (await reply.json()) as {
    wallet: Record<typeof wallet, { amountMinor: string }>;
  };
  return body.wallet[wallet].amountMinor;
};

const createFunded = async (owner: Person, slots: number): Promise<string> => {
  const brand = `brand_${randomUUID().slice(0, 8)}`;
  const { page } = owner;
  await page.goto('/campaigns/new');
  await page.getByLabel(messages.campaigns.titleLabel).fill(`Follow ${brand}`);
  await page.getByLabel(messages.campaigns.accountLabel).fill(brand);
  await page.getByLabel(messages.campaigns.slotsLabel).fill(String(slots));
  await page.getByLabel(messages.campaigns.rewardLabel).fill('5');
  await page.getByRole('button', { name: messages.campaigns.save }).click();
  await expect(page).toHaveURL(/\/campaigns\/[0-9a-f-]{36}$/);
  await page.getByRole('button', { name: messages.campaigns.fund }).click();
  await expect(page.getByText(messages.exchange.campaignStates.active).first()).toBeVisible();
  return brand;
};

const reserveAndFollow = async (
  someone: Person & { readonly handle: string },
  brand: string,
): Promise<void> => {
  const { page } = someone;
  await page.goto('/tasks');
  await page
    .getByRole('listitem')
    .filter({ hasText: `@${brand}` })
    .getByRole('button', { name: messages.tasks.reserve })
    .click();
  await expect(page).toHaveURL(/\/tasks\/[0-9a-f-]{36}$/);
  await control('/follows', { performer: someone.handle, target: brand });
  await page.getByRole('button', { name: messages.tasks.verify }).click();
  await expect(page.getByRole('heading', { name: messages.tasks.heldTitle })).toBeVisible();
};

const endTheHold = async (): Promise<void> => {
  await control('/clock/advance', { ms: 7 * day + 60_000 });
  expect(await tick()).toBe(true);
};

test('funds a campaign, holds the reward of a follow and releases it after seven days', async ({
  browser,
}) => {
  const owner = await advertiser(browser);
  const brand = await createFunded(owner, 1);
  const doer = await performer(browser);

  await reserveAndFollow(doer, brand);
  expect(await balanceOf(doer, 'earnings')).toBe('0');
  expect(await balanceOf(doer, 'pending')).toBe('500');
  await endTheHold();

  await doer.page.goto('/history');
  await expect(doer.page.getByText(messages.exchange.reservationStates.released)).toBeVisible();
  expect(await balanceOf(doer, 'earnings')).toBe('500');
  await owner.page.reload();
  await expect(
    owner.page.getByText(messages.exchange.campaignStates.completed).first(),
  ).toBeVisible();
  await expect(
    owner.page.getByRole('heading', { name: messages.campaignAnalytics.title }),
  ).toBeVisible();
  await expect(
    owner.page.getByRole('img', { name: messages.campaignAnalytics.chartLabel }),
  ).toBeVisible();
});

test('reverses a hold when the follow is withdrawn and opens the slot again', async ({
  browser,
}) => {
  const owner = await advertiser(browser);
  const brand = await createFunded(owner, 1);
  const doer = await performer(browser);

  await reserveAndFollow(doer, brand);
  await control('/unfollows', { performer: doer.handle, target: brand });
  await endTheHold();

  await doer.page.goto('/history');
  await expect(doer.page.getByText(messages.exchange.reversalReasons.unfollowed)).toBeVisible();
  expect(await balanceOf(doer, 'earnings')).toBe('0');
  const next = await performer(browser);
  await next.page.goto('/tasks');
  await expect(next.page.getByRole('listitem').filter({ hasText: `@${brand}` })).toBeVisible();
});

test('cancels a funded campaign and refunds what nobody took', async ({ browser }) => {
  const owner = await advertiser(browser);
  await createFunded(owner, 2);
  expect(await balanceOf(owner, 'campaign')).toBe('98800');

  await owner.page.getByRole('button', { name: messages.campaigns.cancel }).click();
  await owner.page.getByRole('button', { name: messages.campaigns.confirmCancel }).click();

  await expect(
    owner.page.getByText(messages.exchange.campaignStates.cancelled).first(),
  ).toBeVisible();
  expect(await balanceOf(owner, 'campaign')).toBe('100000');
});

test('gives the last slot to exactly one of two performers racing for it', async ({ browser }) => {
  const owner = await advertiser(browser);
  const brand = await createFunded(owner, 1);
  const racers = [await performer(browser), await performer(browser)];
  for (const racer of racers) await racer.page.goto('/tasks');

  await Promise.all(
    racers.map((racer) =>
      racer.page
        .getByRole('listitem')
        .filter({ hasText: `@${brand}` })
        .getByRole('button', { name: messages.tasks.reserve })
        .click(),
    ),
  );

  const landed = await Promise.all(
    racers.map((racer) =>
      racer.page.waitForURL(/\/tasks\/[0-9a-f-]{36}$/, { timeout: 15_000 }).then(
        () => true,
        () => false,
      ),
    ),
  );
  expect(landed.filter(Boolean)).toHaveLength(1);
  const loser = racers[landed.indexOf(false)];
  if (loser !== undefined) {
    await expect(loser.page.getByText(messages.errors.target_full)).toBeVisible();
  }
});

test('waits a day on a new payout account, then an admin settles the withdrawal', async ({
  browser,
}) => {
  const member = await advertiser(browser, '50000', 'earnings');
  const destination = `010${String(Date.now()).slice(-8)}`;
  const { page } = member;
  const withdraw = async () => {
    await page.goto('/wallet');
    await page.getByLabel(messages.withdrawals.amountLabel).fill('200');
    await page
      .getByLabel(messages.withdrawals.channelLabel)
      .selectOption(messages.exchange.payoutChannels.vodafone_cash);
    await page.getByLabel(messages.withdrawals.destinationLabel).fill(destination);
    await page.getByRole('button', { name: messages.withdrawals.submit }).click();
  };

  await withdraw();
  await expect(page.getByText(messages.errors.destination_not_ready)).toBeVisible();
  await control('/clock/advance', { ms: day });
  await withdraw();
  await expect(page.getByText(messages.withdrawals.requested)).toBeVisible();
  await expect(page.getByText(`•••• ${destination.slice(-3)}`)).toBeVisible();
  expect(await balanceOf(member, 'earnings')).toBe('30000');

  const adminContext = await browser.newContext({ locale: 'ar' });
  const admin = await adminContext.newPage();
  await signInAs(admin.request, 'secure-admin');
  await admin.goto('/admin/payouts');
  await admin
    .getByRole('listitem')
    .filter({ hasText: `•••• ${destination.slice(-3)}` })
    .getByRole('link', { name: messages.adminPayouts.openRequest })
    .click();
  await expect(admin.getByText(destination, { exact: true })).toBeVisible();
  await admin.getByLabel(messages.adminPayouts.referenceLabel).fill('VF-2026-1');
  await admin.getByRole('button', { name: messages.adminPayouts.settle }).click();
  await expect(admin.getByText(messages.adminPayouts.done.settled)).toBeVisible();

  await page.goto('/wallet');
  await expect(page.getByText(messages.exchange.payoutStates.settled)).toBeVisible();
  expect(await tick()).toBe(true);
});

test('moves earnings one way into the campaign balance and offers it when a draft is short', async ({
  browser,
}) => {
  const earner = await advertiser(browser, '5000', 'earnings');
  const { page } = earner;

  await page.goto('/campaigns/new');
  await page.getByLabel(messages.campaigns.slotsLabel).fill('10');
  await expect(page.getByRole('link', { name: messages.wallet.short.transfer })).toBeVisible();
  await page.getByRole('link', { name: messages.wallet.short.transfer }).click();
  await expect(page).toHaveURL(/\/wallet#transfer-title$/);
  await page.getByLabel(messages.wallet.transfer.amountLabel).fill('20');
  await page.getByRole('button', { name: messages.wallet.transfer.submit }).click();
  await expect(page.getByText(messages.wallet.transfer.done)).toBeVisible();
  expect(await balanceOf(earner, 'campaign')).toBe('2000');
  expect(await balanceOf(earner, 'earnings')).toBe('3000');

  await page.getByLabel(messages.wallet.transfer.amountLabel).fill('31');
  await page.getByRole('button', { name: messages.wallet.transfer.submit }).click();
  await expect(page.getByText(messages.errors.insufficient_earnings)).toBeVisible();
  const campaignHistory = page.getByRole('region', { name: messages.wallet.campaignTitle });
  await expect(campaignHistory.getByText(messages.exchange.entryKinds.transfer)).toBeVisible();
});

test('prices a service per thousand and fills the chosen reward into the form', async ({
  browser,
}) => {
  const { page } = await advertiser(browser);
  await page.goto('/campaigns/new');

  const tiers = page.getByRole('navigation', { name: messages.campaigns.tiers.title });
  await expect(
    tiers.getByRole('link', { name: new RegExp(messages.campaigns.tiers.basic.name) }),
  ).toHaveAttribute('aria-current', 'page');
  await tiers.getByRole('link', { name: new RegExp(messages.campaigns.tiers.top.name) }).click();
  await expect(page).toHaveURL(/tier=2/);
  await expect(page.getByLabel(messages.campaigns.rewardLabel)).not.toHaveValue('');
  await page
    .getByRole('navigation', { name: messages.campaigns.service.title })
    .getByRole('link', { name: new RegExp(messages.exchange.kinds.like) })
    .click();
  await expect(page).toHaveURL(/kind=like/);
  await expect(page.getByLabel(messages.campaigns.kindLabel)).toHaveValue('like');
});

test('rings the bell for a credit and clears it when everything is read', async ({ browser }) => {
  const { page } = await advertiser(browser, '2500');
  await page.goto('/wallet');

  await page.getByRole('link', { name: new RegExp(`^${messages.notifications.bell}:`) }).click();
  await expect(page).toHaveURL(/\/notifications$/);
  await expect(page.getByRole('button', { name: messages.notifications.markRead })).toHaveCount(1);
  await page.getByRole('button', { name: messages.notifications.markAll }).click();

  await expect(page.getByRole('button', { name: messages.notifications.markRead })).toHaveCount(0);
  await expect(
    page.getByRole('link', { name: messages.notifications.bell, exact: true }),
  ).toBeVisible();
});

test('sorts the feed by reward and renames the account in settings', async ({ browser }) => {
  const doer = await performer(browser);
  const { page } = doer;
  await page.goto('/tasks');
  await page.getByLabel(messages.tasks.sortLabel).selectOption(messages.tasks.sortReward);
  await page.getByRole('button', { name: messages.tasks.applyFilters }).click();
  await expect(page).toHaveURL(/sort=reward/);

  await page.getByRole('link', { name: messages.nav.settings }).click();
  await page.getByLabel(messages.settings.nameLabel, { exact: true }).fill('منفذ تجريبي');
  await page.getByRole('button', { name: messages.settings.saveName }).click();
  await expect(page.getByText(messages.settings.done.name)).toBeVisible();
  await expect(page.getByText(messages.settings.thisDevice)).toBeVisible();
  await page.getByRole('button', { name: messages.settings.signOutOthers }).click();
  await expect(page.getByText(messages.settings.done.sessions)).toBeVisible();
});
