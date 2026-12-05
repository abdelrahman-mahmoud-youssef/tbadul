import {
  campaignResponse,
  linkedAccountsResponse,
  reservationResponse,
  submitTaskResponse,
  telegramLinkResponse,
  walletResponse,
} from '@engagement-exchange/contracts';
import { randomInt } from 'node:crypto';
import { afterEach, describe, expect, it } from 'vitest';
import { pollUpdates } from '../telegram/poll-updates.ts';
import replies from '../telegram/messages/ar.json' with { type: 'json' };
import { fakeTelegramBot } from '../testing/fake-telegram-bot.ts';
import {
  call,
  credit,
  databaseUrl,
  parsed,
  signUp,
  startApi,
  type TestApi,
  uniqueHandle,
  type User,
} from '../testing/harness.ts';
import { follow, unfollow } from '../testing/world.ts';

const dayMs = 86_400_000;

const telegramOn = {
  EXCHANGE_ENABLED: 'true',
  TELEGRAM_ENABLED: 'true',
  TELEGRAM_BOT_TOKEN: 'test-token',
  TELEGRAM_BOT_USERNAME: 'exchange_test_bot',
};

describe.skipIf(databaseUrl === null)('Telegram linking and join tasks', () => {
  let test: TestApi;

  afterEach(async () => {
    await test.close();
  });

  const linkingOf = (api: TestApi) => {
    const linking = api.api.telegram?.linking;
    if (linking === undefined) throw new Error('telegram is off');
    return linking;
  };

  const startLink = async (user: User) =>
    parsed(
      telegramLinkResponse,
      await call(test.app, 'POST', '/api/telegram/link', { cookie: user.cookie }),
    ).link;

  const codeOf = (url: string | undefined) => new URL(url ?? '').searchParams.get('start') ?? '';

  it('refuses the link routes while Telegram is off', async () => {
    test = await startApi({ EXCHANGE_ENABLED: 'true' });
    const user = await signUp(test.app);

    const reply = await call(test.app, 'POST', '/api/telegram/link', { cookie: user.cookie });

    expect(reply.body).toEqual({ error: { code: 'platform_unavailable' } });
    expect(test.api.telegram).toBeUndefined();
  });

  it('links by deep link, replies once in Arabic and refuses an id linked elsewhere', async () => {
    test = await startApi(telegramOn);
    const telegram = fakeTelegramBot();
    const poll = () =>
      pollUpdates({
        bot: telegram.bot,
        linking: linkingOf(test),
        log: { warn: () => undefined },
        timeoutSeconds: 0,
      });
    const owner = await signUp(test.app);
    const other = await signUp(test.app);
    const id = randomInt(100_000_000, 999_999_999);

    const link = await startLink(owner);
    const again = parsed(
      telegramLinkResponse,
      await call(test.app, 'GET', '/api/telegram/link', { cookie: owner.cookie }),
    ).link;
    telegram.send({ id, username: 'Owner_Name' }, `/start ${codeOf(link?.url)}`);
    await poll();
    await poll();
    telegram.send({ id }, `/start ${codeOf((await startLink(other))?.url)}`);
    telegram.send({ id: id + 1 }, '/start');
    telegram.sendFromGroup({ id: id + 2 }, `/start ${codeOf((await startLink(other))?.url)}`);
    telegram.send({ id: id + 3 }, 'hello');
    await poll();
    const linked = parsed(
      linkedAccountsResponse,
      await call(test.app, 'GET', '/api/linked-accounts', { cookie: owner.cookie }),
    );

    expect(link?.url).toMatch(/^https:\/\/t\.me\/exchange_test_bot\?start=[A-Za-z0-9_-]{32}$/);
    expect(again).toEqual(link);
    expect(telegram.replies).toEqual([
      { chatId: id, text: replies.linked },
      { chatId: id, text: replies.account_owned_elsewhere },
      { chatId: id + 1, text: replies.instructions },
    ]);
    expect(linked.platforms.find((entry) => entry.platform === 'telegram')).toMatchObject({
      used: 1,
      accounts: [expect.objectContaining({ handle: 'owner_name' })],
    });
    await expect(linkingOf(test).nextOffset()).resolves.toBeGreaterThan(0);
  });

  it('refuses a channel the bot does not administer, then holds, releases and reverses', async () => {
    test = await startApi(telegramOn);
    const telegram = fakeTelegramBot();
    const link = async (username: string) => {
      const performer = await signUp(test.app);
      telegram.send(
        { id: randomInt(100_000_000, 999_999_999), username },
        `/start ${codeOf((await startLink(performer))?.url)}`,
      );
      await pollUpdates({
        bot: telegram.bot,
        linking: linkingOf(test),
        log: { warn: () => undefined },
        timeoutSeconds: 0,
      });
      test.world.telegramUsers.add(username);
      const { platforms } = parsed(
        linkedAccountsResponse,
        await call(test.app, 'GET', '/api/linked-accounts', { cookie: performer.cookie }),
      );
      const claimId =
        platforms.find((entry) => entry.platform === 'telegram')?.accounts[0]?.claimId ?? '';
      return { performer, handle: username, claimId };
    };
    const kept = await link(uniqueHandle('kept'));
    const lost = await link(uniqueHandle('lost'));
    const advertiser = await signUp(test.app);
    await credit(test, advertiser, 10_000n);
    const channel = uniqueHandle('chan');
    const create = () =>
      call(test.app, 'POST', '/api/campaigns', {
        cookie: advertiser.cookie,
        body: {
          platform: 'telegram',
          title: 'Join us',
          targets: [{ kind: 'follow', account: `@${channel}`, slots: 2, rewardMinor: '500' }],
        },
      });
    test.world.unmanagedChannels.add(channel);
    const refused = await create();
    test.world.unmanagedChannels.delete(channel);
    const { campaign } = parsed(campaignResponse, await create());
    await call(test.app, 'POST', `/api/campaigns/${campaign.id}/fund`, {
      cookie: advertiser.cookie,
    });
    const targetId = campaign.targets[0]?.id ?? '';
    const held = async (who: typeof kept) => {
      const { reservation } = parsed(
        reservationResponse,
        await call(test.app, 'POST', `/api/tasks/${targetId}/reservations`, {
          cookie: who.performer.cookie,
          body: { claimId: who.claimId },
        }),
      );
      follow(test.world, who.handle, channel);
      test.world.clock.advance(30_000);
      return parsed(
        submitTaskResponse,
        await call(test.app, 'POST', `/api/reservations/${reservation.id}/submit`, {
          cookie: who.performer.cookie,
        }),
      );
    };
    const keptSubmit = await held(kept);
    const lostSubmit = await held(lost);
    unfollow(test.world, lost.handle, channel);
    test.world.clock.advance(7 * dayMs + 60_000);
    const exchange = test.api.exchange;
    if (exchange === undefined) throw new Error('the exchange is off');
    for (let round = 0; round < 3; round += 1) {
      const due = await exchange.holds.duePerformers(50);
      for (const performer of due) await exchange.holds.recheckPerformer(performer);
    }
    const walletOf = async (who: typeof kept) =>
      parsed(
        walletResponse,
        await call(test.app, 'GET', '/api/wallet', { cookie: who.performer.cookie }),
      ).wallet.available.amountMinor;

    expect(refused.body).toMatchObject({
      error: {
        code: 'campaign_invalid',
        details: { issues: ['targets.0.telegram_bot_not_admin'] },
      },
    });
    expect([keptSubmit.outcome, lostSubmit.outcome]).toEqual(['verified', 'verified']);
    expect(keptSubmit.reservation.platform).toBe('telegram');
    await expect(walletOf(kept)).resolves.toBe('500');
    await expect(walletOf(lost)).resolves.toBe('0');
    await expect(exchange.reconcile()).resolves.toMatchObject({ ok: true });
  });
});
