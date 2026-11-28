import {
  err,
  ok,
  parseBioToken,
  parseContentId,
  parseHandle,
  type BioToken,
  type ContentId,
  type Handle,
  type Result,
} from '@engagement-exchange/verification';
import { z } from 'zod';

export type Demo =
  | { readonly command: 'profile'; readonly subject: Handle }
  | { readonly command: 'owns'; readonly subject: Handle; readonly token: BioToken }
  | { readonly command: 'follows'; readonly performer: Handle; readonly target: Handle }
  | { readonly command: 'liked'; readonly performer: Handle; readonly content: ContentId }
  | {
      readonly command: 'watch';
      readonly performer: Handle;
      readonly target: Handle;
      readonly every: number | undefined;
      readonly times: number | undefined;
    }
  | {
      readonly command: 'recheck';
      readonly performer: Handle;
      readonly follows: readonly Handle[];
      readonly liked: readonly ContentId[];
    };

export interface RecheckFlags {
  readonly follows?: readonly string[] | undefined;
  readonly liked?: readonly string[] | undefined;
}

export interface WatchFlags {
  readonly every?: string | undefined;
  readonly times?: string | undefined;
}

const whole = z.coerce.number().int().positive().optional();
const watchFlags = z.object({ every: whole, times: whole });

const named =
  <T>(what: string, parse: (input: string) => Result<T, unknown>) =>
  (input: string): Result<T, string> => {
    const parsed = parse(input);
    return parsed.ok ? parsed : err(`invalid ${what}: ${input}`);
  };

const handle = named('handle', (input) => parseHandle('tiktok', input));
const content = named('content', (input) => parseContentId('tiktok', input));
const bioToken = named('bio token', parseBioToken);

const pair = <A, B>(
  first: Result<A, string>,
  second: Result<B, string>,
): Result<readonly [A, B], string> => {
  if (!first.ok) return first;
  if (!second.ok) return second;
  return ok([first.value, second.value]);
};

const parseWatch = (performer: string, target: string, flags: WatchFlags): Result<Demo, string> => {
  const parsed = pair(handle(performer), handle(target));
  if (!parsed.ok) return parsed;
  const plan = watchFlags.safeParse(flags);
  if (!plan.success) {
    return err(
      `invalid --${plan.error.issues.map((issue) => issue.path.join('.')).join(', --')}: use a positive whole number`,
    );
  }
  return ok({
    command: 'watch',
    performer: parsed.value[0],
    target: parsed.value[1],
    every: plan.data.every,
    times: plan.data.times,
  });
};

const all = <T>(items: readonly Result<T, string>[]): Result<readonly T[], string> => {
  const values: T[] = [];
  for (const item of items) {
    if (!item.ok) return item;
    values.push(item.value);
  }
  return ok(values);
};

const parseRecheck = (performer: string, flags: RecheckFlags): Result<Demo, string> => {
  const parsedPerformer = handle(performer);
  if (!parsedPerformer.ok) return parsedPerformer;
  const follows = all((flags.follows ?? []).map(handle));
  if (!follows.ok) return follows;
  const liked = all((flags.liked ?? []).map(content));
  if (!liked.ok) return liked;
  if (follows.value.length === 0 && liked.value.length === 0) {
    return err('recheck needs at least one --follows or --liked');
  }
  return ok({
    command: 'recheck',
    performer: parsedPerformer.value,
    follows: follows.value,
    liked: liked.value,
  });
};

export const parseDemo = (
  positionals: readonly string[],
  flags: WatchFlags & RecheckFlags = {},
): Result<Demo, string> | undefined => {
  const [command, first, second, third] = positionals;
  if (command === 'watch' && first === 'follows' && third !== undefined) {
    return positionals.length === 4 && second !== undefined
      ? parseWatch(second, third, flags)
      : undefined;
  }
  if (command === 'recheck' && first !== undefined && positionals.length === 2) {
    return parseRecheck(first, flags);
  }
  if (command === 'profile' && first !== undefined && positionals.length === 2) {
    const subject = handle(first);
    return subject.ok ? ok({ command, subject: subject.value }) : subject;
  }
  if (first === undefined || second === undefined || positionals.length !== 3) return undefined;
  if (command === 'owns') {
    const parsed = pair(handle(first), bioToken(second));
    return parsed.ok ? ok({ command, subject: parsed.value[0], token: parsed.value[1] }) : parsed;
  }
  if (command === 'follows') {
    const parsed = pair(handle(first), handle(second));
    return parsed.ok
      ? ok({ command, performer: parsed.value[0], target: parsed.value[1] })
      : parsed;
  }
  if (command === 'liked') {
    const parsed = pair(handle(first), content(second));
    return parsed.ok
      ? ok({ command, performer: parsed.value[0], content: parsed.value[1] })
      : parsed;
  }
  return undefined;
};
