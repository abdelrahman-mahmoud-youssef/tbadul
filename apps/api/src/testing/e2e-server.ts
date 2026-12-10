import { createServer, type IncomingMessage } from 'node:http';
import { startTestDatabase } from '@engagement-exchange/db/testing/database';
import { walletKind } from '@engagement-exchange/contracts';
import { z } from 'zod';
import { createApp } from '../app.ts';
import { randomUUID } from 'node:crypto';
import { recheckJob, type RecheckJob } from '@engagement-exchange/exchange';
import { pollUpdates } from '../telegram/poll-updates.ts';
import { fakeTelegramBot } from './fake-telegram-bot.ts';
import { createWorld, follow, promoteToAdmin, sourcesOf, unfollow, worldEnv } from './world.ts';

const settings = z
  .object({
    E2E_API_PORT: z.coerce.number().int().min(1).max(65_535).default(4100),
    E2E_CONTROL_PORT: z.coerce.number().int().min(1).max(65_535).default(4101),
    E2E_WEB_ORIGIN: z.url().default('http://localhost:3100'),
    E2E_OVERRIDES: z
      .string()
      .default('{}')
      .transform((raw): unknown => JSON.parse(raw))
      .pipe(z.record(z.string(), z.string())),
  })
  .parse(process.env);

const host = '127.0.0.1';

const database = await startTestDatabase();
const world = createWorld(Date.now());
const created = await createApp(
  worldEnv(
    { databaseUrl: database.connectionString, webOrigin: settings.E2E_WEB_ORIGIN },
    {
      EXCHANGE_ENABLED: 'true',
      WITHDRAWALS_ENABLED: 'true',
      NOTIFICATIONS_ENABLED: 'true',
      FEED_FILTERS_ENABLED: 'true',
      CAMPAIGN_ANALYTICS_ENABLED: 'true',
      SETTINGS_ENABLED: 'true',
      LANDING_SECTIONS_ENABLED: 'true',
      WALLET_TRANSFER_ENABLED: 'true',
      ACCOUNT_HIDE_ENABLED: 'true',
      ANNOUNCEMENT_BANNER_ENABLED: 'true',
      ...settings.E2E_OVERRIDES,
    },
  ),
  { parts: { sources: sourcesOf(world), clock: world.clock } },
);
if (!created.ok) {
  await database.stop();
  throw new Error(created.error);
}
const { app, api } = created.value;
const { exchange } = api;
if (exchange === undefined) throw new Error('the end-to-end server needs the exchange');
await app.listen({ port: settings.E2E_API_PORT, host });

const handle = z.string().min(1);

const commands = {
  profile: z.object({
    handle,
    isPrivate: z.boolean().optional(),
    missing: z.boolean().optional(),
    followerCount: z.number().int().nonnegative().optional(),
  }),
  follow: z.object({ performer: handle, target: handle }),
  account: z.object({
    handle,
    platform: z.enum(['tiktok', 'instagram', 'telegram', 'youtube']).optional(),
  }),
  telegramStart: z.object({
    id: z.number().int().positive(),
    username: z.string().optional(),
    text: z.string(),
  }),
  unmanaged: z.object({ handle, unmanaged: z.boolean() }),
  failing: z.object({ handle, failing: z.boolean() }),
  advance: z.object({ ms: z.number().int().positive() }),
  admin: z.object({ email: z.email() }),
  credit: z.object({
    email: z.email(),
    amountMinor: z.coerce.bigint().positive(),
    wallet: walletKind.default('campaign'),
  }),
};

const telegram = fakeTelegramBot();

const shutdown = async (): Promise<void> => {
  control.close();
  await app.close();
  await database.stop();
  process.exit(0);
};

const routes: Record<string, (body: unknown) => unknown> = {
  'POST /reset': () => {
    world.profiles.clear();
    world.following.clear();
    world.followsEveryone.clear();
    world.failing.clear();
  },
  'POST /profiles': (body) => {
    const { handle: account, ...profile } = commands.profile.parse(body);
    world.profiles.set(account, profile);
  },
  'POST /follows': (body) => {
    const { performer, target } = commands.follow.parse(body);
    follow(world, performer, target);
  },
  'POST /unfollows': (body) => {
    const { performer, target } = commands.follow.parse(body);
    unfollow(world, performer, target);
  },
  'POST /tick': async () => {
    const queued: RecheckJob[] = [];
    const tick = await exchange.holds.tick({
      enqueue: (name, payload) => {
        if (name === recheckJob) queued.push(payload as RecheckJob);
        return Promise.resolve(undefined);
      },
    });
    const rechecks = [];
    for (const job of queued) {
      rechecks.push(await exchange.holds.recheckPerformer(job.performerPlatformAccountId));
    }
    return { tick, rechecks, invariants: await exchange.reconcile() };
  },
  'POST /credit': async (body) => {
    const { email, amountMinor, wallet } = commands.credit.parse(body);
    const user = await exchange.users.byEmail(email);
    if (user === undefined) throw new Error('no such user');
    const credited = await exchange.trust.credit({
      reference: randomUUID(),
      userId: user.id,
      amountMinor,
      wallet,
      memo: 'end-to-end seed',
      actorUserId: user.id,
    });
    if (!credited.ok) throw new Error(credited.error.kind);
  },
  'POST /follows-everyone': (body) => {
    world.followsEveryone.add(commands.account.parse(body).handle);
  },
  'POST /failing': (body) => {
    const { handle: account, failing } = commands.failing.parse(body);
    if (failing) world.failing.add(account);
    else world.failing.delete(account);
  },
  'GET /clock': () => ({ now: new Date(world.clock.now()).toISOString() }),
  'POST /clock/advance': (body) => {
    world.clock.advance(commands.advance.parse(body).ms);
    return { now: new Date(world.clock.now()).toISOString() };
  },
  'POST /pool': async (body) => {
    const { handle, platform } = commands.account.parse(body);
    const added = await api.verificationAccounts.addVerificationAccount({
      platform: platform ?? 'tiktok',
      account: handle,
    });
    if (!added.ok) throw new Error(added.error.kind);
    return { handle: added.value.account.handle.value, status: added.value.status };
  },
  'POST /telegram/updates': async (body) => {
    const linking = api.telegram?.linking;
    if (linking === undefined) throw new Error('telegram is off');
    const { id, username, text } = commands.telegramStart.parse(body);
    if (username !== undefined) world.telegramUsers.add(username.toLowerCase());
    const before = telegram.replies.length;
    telegram.send({ id, ...(username !== undefined && { username }) }, text);
    await pollUpdates({
      bot: telegram.bot,
      linking,
      log: { warn: () => undefined },
      timeoutSeconds: 0,
    });
    return { replies: telegram.replies.slice(before).map((reply) => reply.text) };
  },
  'POST /telegram/unmanaged': (body) => {
    const { handle: channel, unmanaged } = commands.unmanaged.parse(body);
    if (unmanaged) world.unmanagedChannels.add(channel);
    else world.unmanagedChannels.delete(channel);
  },
  'POST /admins': (body) => promoteToAdmin(api, commands.admin.parse(body).email),
  'POST /shutdown': () => {
    setImmediate(() => void shutdown());
  },
};

const bodyOf = async (request: IncomingMessage): Promise<unknown> => {
  const chunks: Buffer[] = [];
  for await (const chunk of request) chunks.push(chunk as Buffer);
  const text = Buffer.concat(chunks).toString('utf8');
  return text === '' ? {} : JSON.parse(text);
};

const control = createServer((request, response) => {
  const route = routes[`${request.method ?? ''} ${request.url ?? ''}`];
  const send = (status: number, payload: unknown) => {
    response.writeHead(status, { 'content-type': 'application/json' });
    response.end(JSON.stringify(payload ?? {}));
  };
  if (route === undefined) {
    send(404, { error: 'unknown control route' });
    return;
  }
  bodyOf(request)
    .then(route)
    .then(
      (result) => {
        send(200, result);
      },
      (error: unknown) => {
        send(400, { error: error instanceof Error ? error.message : String(error) });
      },
    );
});

control.listen(settings.E2E_CONTROL_PORT, host);

process.once('SIGINT', () => void shutdown());
process.once('SIGTERM', () => void shutdown());

console.info(
  `e2e api on http://${host}:${settings.E2E_API_PORT}, control on http://${host}:${settings.E2E_CONTROL_PORT}`,
);
