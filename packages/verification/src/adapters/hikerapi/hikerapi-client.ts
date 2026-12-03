import type { z } from 'zod';
import type { SourceError } from '../../domain/outcome.ts';
import { err, type Result } from '../../domain/result.ts';
import { decodeJson, failureForStatus, type HttpClient } from '../http/http-client.ts';

export const hikerapiOrigin = 'https://api.hikerapi.com';

export type HikerRead<T> = Result<T, SourceError> | { readonly outcome: 'not_found' };

export interface HikerapiDeps {
  readonly http: HttpClient;
  readonly accessKey: string;
}

export interface HikerapiClient {
  get<T>(
    path: string,
    query: Readonly<Record<string, string>>,
    schema: z.ZodType<T>,
    signal: AbortSignal,
    notFound: 'answer' | 'error',
  ): Promise<HikerRead<T>>;
}

export const hikerapiClient = ({ http, accessKey }: HikerapiDeps): HikerapiClient => ({
  get: async (path, query, schema, signal, notFound) => {
    const url = new URL(path, hikerapiOrigin);
    url.search = new URLSearchParams(query).toString();
    const reply = await http.get(url.toString(), signal, { 'x-access-key': accessKey });
    if (!reply.ok) return reply;
    if (reply.value.status === 404 && notFound === 'answer') return { outcome: 'not_found' };
    if (reply.value.status !== 200) return err(failureForStatus(reply.value.status));
    return decodeJson(reply.value, schema);
  },
});
