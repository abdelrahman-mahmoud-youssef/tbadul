import type { RawUpdate, TelegramBot } from '../telegram/telegram-bot.ts';

interface SentReply {
  readonly chatId: number;
  readonly text: string;
}

export interface FakeTelegramBot {
  readonly bot: TelegramBot;
  readonly replies: SentReply[];
  send(from: { readonly id: number; readonly username?: string }, text: string): void;
  sendFromGroup(from: { readonly id: number }, text: string): void;
}

let nextUpdateId = Date.now();

export const fakeTelegramBot = (): FakeTelegramBot => {
  const pending: RawUpdate[] = [];
  const replies: SentReply[] = [];
  const queue = (chat: { id: number; type: string }, from: object, text: string) => {
    pending.push({ update_id: (nextUpdateId += 1), message: { chat, from, text } });
  };
  return {
    bot: {
      getUpdates: (offset) =>
        Promise.resolve({
          ok: true,
          updates: pending.filter((update) => update.update_id >= offset),
        }),
      sendMessage: (chatId, text) => {
        replies.push({ chatId, text });
        return Promise.resolve(true);
      },
    },
    replies,
    send: (from, text) => {
      queue({ id: from.id, type: 'private' }, { ...from, is_bot: false }, text);
    },
    sendFromGroup: (from, text) => {
      queue({ id: -from.id, type: 'group' }, { ...from, is_bot: false }, text);
    },
  };
};
