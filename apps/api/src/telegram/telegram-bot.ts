import {
  createHttpClient,
  telegramClient,
  type HttpClient,
  type SourceError,
} from '@engagement-exchange/verification';
import { z } from 'zod';

export const updateSchema = z.object({
  update_id: z.number().int().nonnegative(),
  message: z
    .object({
      chat: z.object({ id: z.number().int(), type: z.string() }),
      from: z
        .object({
          id: z.number().int().positive(),
          is_bot: z.boolean(),
          username: z.string().optional(),
        })
        .optional(),
      text: z.string().optional(),
    })
    .optional(),
});

const rawUpdate = z.looseObject({ update_id: z.number().int().nonnegative() });

export type RawUpdate = z.infer<typeof rawUpdate>;

type UpdatesRead =
  | { readonly ok: true; readonly updates: readonly RawUpdate[] }
  | { readonly ok: false; readonly error: SourceError };

export interface TelegramBot {
  getUpdates(offset: number, timeoutSeconds: number): Promise<UpdatesRead>;
  sendMessage(chatId: number, text: string): Promise<boolean>;
}

interface TelegramBotOptions {
  readonly token: string;
  readonly timeoutMs: number;
  readonly http?: HttpClient;
}

const sentSchema = z.object({ message_id: z.number().int() });

const timedOut = (error: unknown): SourceError => ({
  kind: 'timeout',
  message: error instanceof Error ? error.name : 'aborted',
});

export const telegramBot = ({
  token,
  timeoutMs,
  http = createHttpClient({ headers: () => ({}) }),
}: TelegramBotOptions): TelegramBot => {
  const client = telegramClient({ http, token });
  return {
    getUpdates: async (offset, timeoutSeconds) => {
      const read = await client
        .call(
          'getUpdates',
          {
            offset: String(offset),
            timeout: String(timeoutSeconds),
            allowed_updates: JSON.stringify(['message']),
          },
          z.array(rawUpdate),
          AbortSignal.timeout(timeoutSeconds * 1000 + timeoutMs),
        )
        .catch((error: unknown) => ({ ok: false as const, error: timedOut(error) }));
      if ('outcome' in read) {
        return { ok: false, error: { kind: 'http', message: read.description } };
      }
      return read.ok ? { ok: true, updates: read.value } : read;
    },
    sendMessage: async (chatId, text) => {
      const sent = await client
        .call(
          'sendMessage',
          { chat_id: String(chatId), text },
          sentSchema,
          AbortSignal.timeout(timeoutMs),
        )
        .catch(() => undefined);
      return sent !== undefined && !('outcome' in sent) && sent.ok;
    },
  };
};
