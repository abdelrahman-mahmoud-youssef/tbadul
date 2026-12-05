import { randomInt, randomUUID } from 'node:crypto';
import { gzipSync } from 'node:zlib';
import { expect, test, type Browser, type Page } from '@playwright/test';
import { z } from 'zod';
import messages from '../../messages/ar.json' with { type: 'json' };
import { audit } from '../audit';
import { control, tick } from '../control';
import { controlOrigin } from '../origins';
import { signInAs } from '../session';

test.describe.configure({ mode: 'serial', timeout: 240_000 });

const day = 86_400_000;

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

const pressStart = async (id: number, username: string, text: string): Promise<string[]> => {
  const response = await fetch(`${controlOrigin}/telegram/updates`, {
    method: 'POST',
    body: JSON.stringify({ id, username, text }),
    signal: AbortSignal.timeout(10_000),
  });
  if (!response.ok) throw new Error(`/telegram/updates answered ${response.status}`);
  return z.object({ replies: z.array(z.string()) }).parse(await response.json()).replies;
};

const linkTelegram = async (page: Page, username: string, audited: boolean) => {
  const copy = messages.link.telegram;
  await withinBudget(page, '/accounts/link?platform=telegram');
  if (audited) await audit(page, 'telegram-link');
  await page.getByRole('button', { name: copy.create }).click();
  const open = page.getByRole('link', { name: copy.open });
  await expect(open).toHaveAttribute(
    'href',
    /^https:\/\/t\.me\/exchange_e2e_bot\?start=[A-Za-z0-9_-]{32}$/,
  );
  if (audited) await audit(page, 'telegram-link-code');
  const code = new URL((await open.getAttribute('href')) ?? '').searchParams.get('start');
  const replies = await pressStart(randomInt(100_000_000, 999_999_999), username, `/start ${code}`);
  expect(replies).toHaveLength(1);
  await page.getByRole('link', { name: copy.refresh }).click();
  await expect(page.getByRole('status').filter({ hasText: copy.linkedTitle })).toContainText(
    `@${username}`,
  );
  await expect(page.getByRole('button', { name: copy.create })).toBeVisible();
};

test('runs a Telegram join task from linking through release and reversal', async ({ browser }) => {
  const owner = await signedIn(browser);
  await control('/credit', { email: owner.email, amountMinor: '100000' });
  const channel = `chan_${randomUUID().slice(0, 8)}`;
  const save = async () => {
    await owner.page.getByLabel(messages.campaigns.titleLabel).fill(`Join ${channel}`);
    await owner.page.getByLabel(messages.campaigns.accountLabel).fill(`@${channel}`);
    await owner.page.getByLabel(messages.campaigns.slotsLabel).fill('2');
    await owner.page.getByLabel(messages.campaigns.rewardLabel).fill('5');
    await owner.page.getByRole('button', { name: messages.campaigns.save }).click();
  };
  await control('/telegram/unmanaged', { handle: channel, unmanaged: true });
  await withinBudget(owner.page, '/campaigns/new?platform=telegram');
  await save();
  await expect(owner.page.getByText(messages.campaigns.telegramBotNotAdmin)).toBeVisible();
  await audit(owner.page, 'telegram-campaign-bot-not-admin');
  await control('/telegram/unmanaged', { handle: channel, unmanaged: false });
  await save();
  await expect(owner.page).toHaveURL(/\/campaigns\/[0-9a-f-]{36}$/);
  await owner.page.getByRole('button', { name: messages.campaigns.fund }).click();
  await expect(owner.page.getByText(messages.exchange.campaignStates.active).first()).toBeVisible();

  const performers = [];
  for (const name of ['kept', 'lost']) {
    const someone = await signedIn(browser);
    const username = `${name}_${randomUUID().slice(0, 8)}`;
    await linkTelegram(someone.page, username, name === 'kept');
    performers.push({ ...someone, username });
  }
  const [kept, lost] = performers;
  if (kept === undefined || lost === undefined) throw new Error('two performers expected');

  for (const someone of [kept, lost]) {
    await withinBudget(someone.page, '/tasks');
    const card = someone.page.getByRole('listitem').filter({ hasText: `@${channel}` });
    await expect(card).toContainText(messages.platforms.telegram.name);
    await expect(card).toContainText(messages.exchange.kinds.join);
    await card.getByRole('button', { name: messages.tasks.reserve }).click();
    await expect(someone.page).toHaveURL(/\/tasks\/[0-9a-f-]{36}$/);
    await expect(someone.page.getByRole('link', { name: /تيليجرام/ })).toHaveAttribute(
      'href',
      `https://t.me/${channel}`,
    );
    await control('/follows', { performer: someone.username, target: channel });
    await someone.page.getByRole('button', { name: messages.tasks.verify }).click();
    await expect(
      someone.page.getByRole('heading', { name: messages.tasks.heldTitle }),
    ).toBeVisible();
  }
  await audit(kept.page, 'telegram-task-held');

  await control('/unfollows', { performer: lost.username, target: channel });
  await control('/clock/advance', { ms: 7 * day + 60_000 });
  expect(await tick()).toBe(true);

  await withinBudget(kept.page, '/history');
  await expect(kept.page.getByText(messages.exchange.reservationStates.released)).toBeVisible();
  await audit(kept.page, 'telegram-history');
  await lost.page.goto('/history');
  await expect(lost.page.getByText(messages.exchange.reversalReasons.unfollowed)).toBeVisible();
});
