import type { TelegramLinking } from '@engagement-exchange/social-accounts';
import replies from './messages/ar.json' with { type: 'json' };
import { updateSchema, type RawUpdate, type TelegramBot } from './telegram-bot.ts';

export const pollTimeoutSeconds = 25;

interface PollLog {
  warn(fields: Record<string, unknown>, message: string): void;
}

export interface PollDeps {
  readonly bot: TelegramBot;
  readonly linking: TelegramLinking;
  readonly log: PollLog;
  readonly timeoutSeconds: number;
}

type Reply = keyof typeof replies;

const startCommand = /^\/start(?:@\w+)?(?:\s+(\S+))?\s*$/;

const deepLinkCode = /^[A-Za-z0-9_-]{1,64}$/;

const handle = async (deps: PollDeps, raw: RawUpdate): Promise<void> => {
  const update = updateSchema.safeParse(raw);
  const message = update.success ? update.data.message : undefined;
  const from = message?.from;
  const command = startCommand.exec(message?.text ?? '');
  if (
    message === undefined ||
    from === undefined ||
    from.is_bot ||
    message.chat.type !== 'private' ||
    command === null
  ) {
    await deps.linking.skip(raw.update_id);
    return;
  }
  const code = command[1];
  let reply: Reply = 'instructions';
  if (code !== undefined && deepLinkCode.test(code)) {
    const redeemed = await deps.linking.redeem({
      updateId: raw.update_id,
      code,
      telegramUserId: String(from.id),
      ...(from.username !== undefined && { username: from.username }),
    });
    reply = redeemed.ok ? 'linked' : redeemed.error;
  } else {
    await deps.linking.skip(raw.update_id);
  }
  if (!(await deps.bot.sendMessage(message.chat.id, replies[reply]))) {
    deps.log.warn({ updateId: raw.update_id }, 'telegram reply not delivered');
  }
};

export const pollUpdates = async (deps: PollDeps): Promise<boolean> => {
  const offset = await deps.linking.nextOffset();
  const read = await deps.bot.getUpdates(offset, deps.timeoutSeconds);
  if (!read.ok) {
    deps.log.warn({ kind: read.error.kind }, 'telegram updates not read');
    return false;
  }
  for (const update of read.updates) await handle(deps, update);
  return true;
};
