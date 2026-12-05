import { z } from 'zod';
import type { SourceError } from '../../domain/outcome.ts';
import { err, ok, type Result } from '../../domain/result.ts';
import { decodeJson, failureForStatus, type HttpClient } from '../http/http-client.ts';

export const telegramOrigin = 'https://api.telegram.org';

export interface TelegramDeps {
  readonly http: HttpClient;
  readonly token: string;
}

const envelope = z.object({
  ok: z.boolean(),
  result: z.unknown().optional(),
  description: z.string().optional(),
  parameters: z.object({ retry_after: z.number().int().optional() }).optional(),
});

export type BotRead<T> =
  Result<T, SourceError> | { readonly outcome: 'not_found'; readonly description: string };

export interface TelegramClient {
  call<T>(
    method: string,
    query: Readonly<Record<string, string>>,
    schema: z.ZodType<T>,
    signal: AbortSignal,
  ): Promise<BotRead<T>>;
}

export const telegramClient = ({ http, token }: TelegramDeps): TelegramClient => ({
  call: async (method, query, schema, signal) => {
    const url = new URL(`/bot${token}/${method}`, telegramOrigin);
    url.search = new URLSearchParams(query).toString();
    const reply = await http.get(url.toString(), signal);
    if (!reply.ok) return reply;
    const body = decodeJson(reply.value, envelope);
    if (!body.ok) return body;
    if (reply.value.status === 429 || body.value.parameters?.retry_after !== undefined) {
      return err(failureForStatus(429, 'telegram flood control'));
    }
    if (!body.value.ok) {
      const description = body.value.description ?? '';
      return reply.value.status === 400 && /not found/i.test(description)
        ? { outcome: 'not_found', description }
        : err(failureForStatus(reply.value.status, `telegram ${description}`));
    }
    const result = schema.safeParse(body.value.result);
    return result.success
      ? ok(result.data)
      : err({ kind: 'parse', message: 'telegram result did not match' });
  },
});
