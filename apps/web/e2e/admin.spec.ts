import { randomUUID } from 'node:crypto';
import { expect, test, type APIRequestContext, type Page } from '@playwright/test';
import messages from '../messages/ar.json' with { type: 'json' };
import { control } from './control';
import { webOrigin } from './origins';
import { password, signInAs } from './session';
import { totpCode } from './totp';

const twoFactor = messages.twoFactor;
const users = messages.adminUsers;
const campaigns = messages.adminCampaigns;

const memberIdOf = async (admin: APIRequestContext, email: string): Promise<string> => {
  const reply = await admin.get(`/api/admin/users?email=${encodeURIComponent(email)}`);
  expect(reply.ok()).toBe(true);
  return ((await reply.json()) as { user: { id: string } }).user.id;
};

const codeFromPage = async (page: Page): Promise<string> => {
  const secret = (await page.locator('code').textContent()) ?? '';
  return totpCode(`otpauth://totp/admin?secret=${secret.trim()}`);
};

test('enrols an admin in two-factor and asks for the code at the next sign-in', async ({
  page,
}) => {
  const email = await signInAs(page.request, 'admin');

  await page.goto('/security');
  await page.getByLabel(twoFactor.passwordLabel).fill(password);
  await page.getByRole('button', { name: twoFactor.start }).click();
  await expect(page.getByRole('heading', { name: twoFactor.backupTitle })).toBeVisible();
  await expect(page.getByRole('img', { name: twoFactor.qrLabel })).toBeVisible();
  await expect(page.getByRole('link', { name: twoFactor.openApp })).toHaveAttribute(
    'href',
    /^otpauth:\/\/totp\/Muftah%20Alshohra:/,
  );
  await expect(page.getByRole('button', { name: twoFactor.copySecret })).toBeVisible();
  const code = await codeFromPage(page);
  await page.getByLabel(twoFactor.codeLabel).fill(code);
  await page.getByRole('button', { name: twoFactor.confirm }).click();
  await expect(page.getByRole('heading', { name: twoFactor.enabledTitle })).toBeVisible();

  await page.getByRole('button', { name: messages.shell.user.menu }).click();
  await page.getByRole('button', { name: messages.auth.signOut }).click();
  await expect(page).toHaveURL('/');
  await page.goto('/sign-in');
  await page.getByLabel(messages.credentials.email).fill(email);
  await page.getByLabel(messages.credentials.password).fill(password);
  await page.getByRole('button', { name: messages.signIn.submit }).click();
  await page.getByLabel(messages.credentials.codeLabel).fill('000000');
  await page.getByRole('button', { name: messages.credentials.codeSubmit }).click();
  await expect(page.getByText(messages.credentials.failures.invalidCode)).toBeVisible();
  await page.getByLabel(messages.credentials.codeLabel).fill(code);
  await page.getByRole('button', { name: messages.credentials.codeSubmit }).click();

  await expect(page).toHaveURL('/home');
});

test('publishes a banner that a member dismisses for good, then retires it', async ({
  page,
  browser,
}) => {
  const settings = messages.adminSettings.announcement;
  const body = `ملاحظة ${String(Date.now())}`;
  await signInAs(page.request, 'secure-admin');
  await page.goto('/admin/settings');
  await page.getByLabel(settings.bodyLabel).fill(body);
  await page.getByRole('button', { name: settings.publish }).click();
  await expect(page.getByText(settings.published)).toBeVisible();

  const member = await (await browser.newContext({ locale: 'ar' })).newPage();
  await signInAs(member.request, 'user');
  await member.goto('/home');
  const banner = member.getByRole('complementary', { name: messages.shell.announcement.label });
  await expect(banner).toContainText(body);
  const saved = member.waitForResponse(
    (response) => response.request().method() === 'POST' && response.ok(),
  );
  await banner.getByRole('button', { name: messages.shell.announcement.dismiss }).click();
  await saved;
  await expect(banner).toHaveCount(0);
  await member.reload();
  await expect(member.getByText(body)).toHaveCount(0);

  await page.getByRole('button', { name: settings.retire }).click();
  await expect(page.getByText(settings.retired)).toBeVisible();
});

test('runs reconciliation on demand and lists every check', async ({ page }) => {
  await signInAs(page.request, 'secure-admin');
  await page.goto('/admin/ops');

  await page.getByRole('button', { name: messages.adminOps.runNow }).click();

  await expect(page).toHaveURL(/done=reconciled/);
  await expect(page.getByText(messages.adminOps.checkPassed, { exact: true })).toHaveCount(10);
});

test('sends an admin without two-factor to enrol before money screens', async ({ page }) => {
  await signInAs(page.request, 'admin');

  await page.goto('/admin/ops');

  await expect(page.getByRole('heading', { name: twoFactor.requiredTitle })).toBeVisible();
  await page.getByRole('link', { name: twoFactor.requiredAction }).click();
  await expect(page).toHaveURL('/security');
});

test('credits a wallet once and freezes and lifts withdrawals', async ({ page, request }) => {
  const memberEmail = await signInAs(request, 'user');
  await signInAs(page.request, 'secure-admin');

  await page.goto('/admin/users');
  await page.getByLabel(users.searchLabel).fill(memberEmail);
  await page.getByRole('button', { name: users.find }).click();
  await expect(page.getByRole('heading', { level: 1, name: users.detailTitle })).toBeVisible();

  await page.getByLabel(users.amountLabel).fill('120.50');
  await page.getByLabel(users.memoLabel).fill('bank transfer');
  await page.getByRole('button', { name: users.submitCredit }).click();
  await expect(page.getByText(users.done.credited)).toBeVisible();
  const wallet = (await (await request.get('/api/wallet')).json()) as {
    wallet: { campaign: { amountMinor: string } };
  };
  expect(wallet.wallet.campaign.amountMinor).toBe('12050');

  await page.getByLabel(users.reasonLabel).fill('review');
  await page.getByRole('button', { name: users.freeze }).click();
  await expect(page.getByText(users.done.frozen)).toBeVisible();
  await page.getByRole('button', { name: users.unfreeze }).click();
  await expect(page.getByText(users.notFrozen)).toBeVisible();
});

test('suspends a campaign and puts it back', async ({ page, request }) => {
  const memberEmail = await signInAs(request, 'user');
  await signInAs(page.request, 'secure-admin');
  const memberId = await memberIdOf(page.request, memberEmail);
  const credited = await page.request.post('/api/admin/adjustments', {
    headers: { origin: webOrigin },
    data: { reference: randomUUID(), userId: memberId, amountMinor: '6000', memo: 'seed' },
  });
  expect(credited.ok()).toBe(true);
  const brand = `brand_${randomUUID().slice(0, 8)}`;
  await control('/profiles', { handle: brand });
  const title = `Moderated ${randomUUID().slice(0, 6)}`;
  const created = await request.post('/api/campaigns', {
    headers: { origin: webOrigin },
    data: {
      platform: 'tiktok',
      title,
      targets: [{ kind: 'follow', account: brand, slots: 10, rewardMinor: '500' }],
    },
  });
  expect(created.status()).toBe(201);
  const { campaign } = (await created.json()) as { campaign: { id: string } };
  const funded = await request.post(`/api/campaigns/${campaign.id}/fund`, {
    headers: { origin: webOrigin },
  });
  expect(funded.ok()).toBe(true);

  await page.goto('/admin/campaigns?state=active');
  const card = page.getByRole('listitem').filter({ hasText: title });
  await card.getByLabel(campaigns.reasonLabel).fill('misleading title');
  await card.getByRole('button', { name: campaigns.suspend }).click();
  await expect(page.getByText(campaigns.done.suspended)).toBeVisible();

  await page.goto('/admin/campaigns?state=suspended');
  await page
    .getByRole('listitem')
    .filter({ hasText: title })
    .getByRole('button', { name: campaigns.unsuspend })
    .click();
  await expect(page.getByText(campaigns.done.unsuspended)).toBeVisible();
});
