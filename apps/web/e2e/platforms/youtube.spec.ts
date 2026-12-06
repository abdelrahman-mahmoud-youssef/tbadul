import { randomUUID } from 'node:crypto';
import { gzipSync } from 'node:zlib';
import { expect, test, type Browser, type Page } from '@playwright/test';
import messages from '../../messages/ar.json' with { type: 'json' };
import { audit } from '../audit';
import { control, tick } from '../control';
import { webOrigin } from '../origins';
import { signInAs } from '../session';

test.describe.configure({ mode: 'serial', timeout: 240_000 });

const day = 86_400_000;
const pool = `yt_pool_${randomUUID().slice(0, 6)}`;

const withinBudget = async (page: Page, path: string): Promise<void> => {
  const sizes: Promise<number>[] = [];
  page.on('response', (response) => {
    if (response.request().resourceType() === 'script') {
      sizes.push(response.body().then((body) => gzipSync(body).length));
    }
  });
  await page.goto(path, { waitUntil: 'networkidle' });
  const bytes = (await Promise.all(sizes)).reduce((sum, size) => sum + size, 0);
  expect(bytes).toBeLessThanOrEqual(150 * 1024);
};

const signedIn = async (browser: Browser) => {
  const page = await (await browser.newContext({ locale: 'ar' })).newPage();
  const email = await signInAs(page.request, 'user');
  return { page, email };
};

const linkYoutube = async (page: Page, handle: string, audited: boolean) => {
  await withinBudget(page, '/accounts/link?platform=youtube');
  await page.getByLabel(messages.link.accountLabel).fill(`@${handle}`);
  await page.getByRole('button', { name: messages.link.start }).click();
  await expect(page.getByRole('heading', { name: messages.follow.title })).toBeVisible();
  await expect(
    page.getByRole('link', {
      name: messages.follow.open.replace('{platform}', messages.platforms.youtube.name),
    }),
  ).toHaveAttribute('href', `https://www.youtube.com/@${pool}`);
  if (audited) await audit(page, 'youtube-link-follow');
  const claimId = new URL(page.url()).pathname.split('/').pop() ?? '';
  await control('/follows', { performer: handle, target: pool });
  await control('/clock/advance', { ms: 30_000 });
  const verified = await page.request.post(`/api/claims/${claimId}/verify`, {
    headers: { origin: webOrigin },
  });
  expect(await verified.json()).toMatchObject({ outcome: 'verified' });
  await page.reload();
  await expect(page.getByRole('heading', { name: messages.receipt.title })).toBeVisible();
};

test.beforeAll(async () => {
  await control('/pool', { handle: pool, platform: 'youtube' });
});

test('refuses a channel whose subscriptions are private, with the steps to make them public', async ({
  browser,
}) => {
  const someone = await signedIn(browser);
  const handle = `hidden_${randomUUID().slice(0, 8)}`;
  await control('/profiles', { handle, isPrivate: true });
  await withinBudget(someone.page, '/accounts/link?platform=youtube');
  await someone.page.getByLabel(messages.link.accountLabel).fill(`@${handle}`);
  await someone.page.getByRole('button', { name: messages.link.start }).click();
  await expect(someone.page.getByText(messages.eligibility.youtube.hidden)).toBeVisible();
  await audit(someone.page, 'youtube-eligibility-hidden');
});

test('runs a YouTube subscribe task from linking through release and reversal', async ({
  browser,
}) => {
  const owner = await signedIn(browser);
  await control('/credit', { email: owner.email, amountMinor: '100000' });
  const brand = `brand_${randomUUID().slice(0, 8)}`;
  await withinBudget(owner.page, '/campaigns/new?platform=youtube');
  await audit(owner.page, 'youtube-campaign-new');
  await expect(owner.page.getByRole('option', { name: messages.exchange.kinds.like })).toHaveCount(
    0,
  );
  await owner.page.getByLabel(messages.campaigns.titleLabel).fill(`Subscribe ${brand}`);
  await owner.page
    .getByLabel(messages.campaigns.accountLabel)
    .fill(`https://www.youtube.com/@${brand}`);
  await owner.page.getByLabel(messages.campaigns.slotsLabel).fill('2');
  await owner.page.getByLabel(messages.campaigns.rewardLabel).fill('5');
  await owner.page.getByRole('button', { name: messages.campaigns.save }).click();
  await expect(owner.page).toHaveURL(/\/campaigns\/[0-9a-f-]{36}$/);
  await owner.page.getByRole('button', { name: messages.campaigns.fund }).click();
  await expect(owner.page.getByText(messages.exchange.campaignStates.active).first()).toBeVisible();

  const performers = [];
  for (const name of ['kept', 'lost']) {
    const someone = await signedIn(browser);
    const handle = `${name}_${randomUUID().slice(0, 8)}`;
    await linkYoutube(someone.page, handle, name === 'kept');
    performers.push({ ...someone, handle });
  }
  const [kept, lost] = performers;
  if (kept === undefined || lost === undefined) throw new Error('two performers expected');
  await audit(kept.page, 'youtube-linked');

  for (const someone of [kept, lost]) {
    await withinBudget(someone.page, '/tasks');
    const card = someone.page.getByRole('listitem').filter({ hasText: `@${brand}` });
    await expect(card).toContainText(messages.platforms.youtube.name);
    await expect(card).toContainText(messages.exchange.kinds.subscribe);
    await card.getByRole('button', { name: messages.tasks.reserve }).click();
    await expect(someone.page).toHaveURL(/\/tasks\/[0-9a-f-]{36}$/);
    await expect(someone.page.getByRole('link', { name: /يوتيوب/ })).toHaveAttribute(
      'href',
      `https://www.youtube.com/@${brand}`,
    );
    await control('/follows', { performer: someone.handle, target: brand });
    await someone.page.getByRole('button', { name: messages.tasks.verify }).click();
    await expect(
      someone.page.getByRole('heading', { name: messages.tasks.heldTitle }),
    ).toBeVisible();
  }
  await audit(kept.page, 'youtube-task-held');

  await control('/unfollows', { performer: lost.handle, target: brand });
  await control('/clock/advance', { ms: 7 * day + 60_000 });
  expect(await tick()).toBe(true);

  await withinBudget(kept.page, '/history');
  await expect(kept.page.getByText(messages.exchange.reservationStates.released)).toBeVisible();
  await lost.page.goto('/history');
  await expect(lost.page.getByText(messages.exchange.reversalReasons.unfollowed)).toBeVisible();
});
