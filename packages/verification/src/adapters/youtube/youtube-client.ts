import { z } from 'zod';
import type { SourceError } from '../../domain/outcome.ts';
import { err, type Result } from '../../domain/result.ts';
import { decodeJson, failureForStatus, type HttpClient } from '../http/http-client.ts';

export const youtubeOrigin = 'https://www.googleapis.com';

export interface YoutubeDeps {
  readonly http: HttpClient;
  readonly apiKey: string;
}

export const answerableReasons = [
  'subscriptionForbidden',
  'accountClosed',
  'accountSuspended',
  'subscriberNotFound',
] as const;

export type AnswerableReason = (typeof answerableReasons)[number];

const errorBody = z.object({
  error: z.object({
    errors: z.array(z.object({ reason: z.string() })).optional(),
    details: z.array(z.object({ reason: z.string().optional() })).optional(),
  }),
});

export type YoutubeRead<T> = Result<T, SourceError> | { readonly refused: AnswerableReason };

export interface YoutubeClient {
  list<T>(
    resource: 'channels' | 'subscriptions',
    query: Readonly<Record<string, string>>,
    schema: z.ZodType<T>,
    signal: AbortSignal,
  ): Promise<YoutubeRead<T>>;
}

const reasonOf = (text: string, status: number): string | undefined => {
  const body = decodeJson({ status, headers: new Headers(), text }, errorBody);
  if (!body.ok) return undefined;
  return body.value.error.errors?.[0]?.reason ?? body.value.error.details?.[0]?.reason;
};

const isAnswerable = (reason: string | undefined): reason is AnswerableReason =>
  answerableReasons.some((known) => known === reason);

export const youtubeClient = ({ http, apiKey }: YoutubeDeps): YoutubeClient => ({
  list: async (resource, query, schema, signal) => {
    const url = new URL(`/youtube/v3/${resource}`, youtubeOrigin);
    url.search = new URLSearchParams({ ...query, key: apiKey }).toString();
    const reply = await http.get(url.toString(), signal);
    if (!reply.ok) return reply;
    const { status, text } = reply.value;
    if (status === 200) return decodeJson(reply.value, schema);
    const reason = reasonOf(text, status);
    if (isAnswerable(reason)) return { refused: reason };
    return err(
      reason === 'quotaExceeded' || reason === 'rateLimitExceeded'
        ? { kind: 'rate_limited', message: `youtube ${reason}`, httpStatus: status }
        : failureForStatus(status, `youtube ${reason ?? String(status)}`),
    );
  },
});
