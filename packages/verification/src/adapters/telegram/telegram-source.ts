import { z } from 'zod';
import { accountId } from '../../domain/account-id.ts';
import { failed, type Answer } from '../../domain/answer.ts';
import type { FollowsRead } from '../../domain/follows-batch.ts';
import type { VerificationSource } from '../../ports/verification-source.ts';
import { defineSource } from '../define-source.ts';
import { requests } from '../list-scan.ts';
import { telegramClient, type TelegramDeps } from './telegram-client.ts';

const chatSchema = z.object({ id: z.number().int(), type: z.string() });

const memberSchema = z.object({
  status: z.enum(['creator', 'administrator', 'member', 'restricted', 'left', 'kicked']),
  is_member: z.boolean().optional(),
  user: z.object({ id: z.number().int() }).optional(),
});

const adminsSchema = z.array(memberSchema);

const botSchema = z.object({ id: z.number().int() });

const isMember = (member: z.infer<typeof memberSchema>): boolean =>
  member.status === 'creator' ||
  member.status === 'administrator' ||
  member.status === 'member' ||
  (member.status === 'restricted' && member.is_member === true);

export const telegramSource = (deps: TelegramDeps): VerificationSource => {
  const client = telegramClient(deps);
  let botId: number | undefined;

  const ownId = async (signal: AbortSignal): Promise<number | undefined> => {
    if (botId !== undefined) return botId;
    const me = await client.call('getMe', {}, botSchema, signal);
    if ('outcome' in me || !me.ok) return undefined;
    botId = me.value.id;
    return botId;
  };

  return defineSource(
    { name: 'telegram', platform: 'telegram' },
    {
      profile: async (check, context): Promise<Answer<'profile'>> => {
        const chatId = `@${check.subject.value}`;
        const chat = await client.call('getChat', { chat_id: chatId }, chatSchema, context.signal);
        if ('outcome' in chat) return { outcome: 'not_found', cost: requests(1) };
        if (!chat.ok) return failed(chat.error, requests(1));
        const [admins, me] = await Promise.all([
          client.call('getChatAdministrators', { chat_id: chatId }, adminsSchema, context.signal),
          ownId(context.signal),
        ]);
        const managedByUs =
          !('outcome' in admins) &&
          admins.ok &&
          me !== undefined &&
          admins.value.some((admin) => admin.user?.id === me);
        const id = String(chat.value.id);
        return {
          outcome: 'verified',
          evidence: {
            accountId: accountId('telegram', id, id),
            bio: '',
            isPrivate: false,
            managedByUs,
          },
          cost: requests(3),
        };
      },
      follows: async (check, context): Promise<FollowsRead> => {
        const user = check.performerId?.numericId;
        if (user === undefined) {
          const unsupported = failed({
            kind: 'unsupported',
            message: 'telegram checks members by numeric id',
          });
          return { answers: check.targets.map(() => unsupported), listed: [] };
        }
        const answers: Answer<'follows'>[] = [];
        for (const target of check.targets) {
          const chat = target.targetId.numericId;
          if (chat === undefined) {
            answers.push(failed({ kind: 'unsupported', message: 'target has no chat id' }));
            continue;
          }
          const member = await client.call(
            'getChatMember',
            { chat_id: chat, user_id: user },
            memberSchema,
            context.signal,
          );
          if ('outcome' in member) {
            answers.push(failed({ kind: 'unsupported', message: member.description }, requests(1)));
          } else if (!member.ok) {
            answers.push(failed(member.error, requests(1)));
          } else {
            answers.push({
              outcome: isMember(member.value) ? 'verified' : 'not_following',
              evidence: { pagesRead: 1, listExhausted: true, entriesRead: 1 },
              cost: requests(1),
            });
          }
        }
        return { answers, listed: [] };
      },
    },
  );
};
