import { z } from 'zod';
import { moneyJson, pageOf } from './money.ts';
import { isoTime } from './vocabulary.ts';

export const notificationKind = z.enum([
  'reward_released',
  'reward_reversed',
  'task_expired',
  'campaign_completed',
  'campaign_suspended',
  'credit_added',
  'strike_recorded',
  'withdrawals_frozen',
  'payout_settled',
  'payout_failed',
]);
export type NotificationKind = z.infer<typeof notificationKind>;

export const notification = z.object({
  id: z.uuid(),
  kind: notificationKind,
  amount: moneyJson.optional(),
  reason: z.string().optional(),
  subjectId: z.uuid().optional(),
  title: z.string().optional(),
  createdAt: isoTime,
  read: z.boolean(),
});
export type Notification = z.infer<typeof notification>;

export const notificationPage = pageOf(notification);
export type NotificationPage = z.infer<typeof notificationPage>;

export const unreadNotifications = z.object({ unread: z.number().int().nonnegative() });
export type UnreadNotifications = z.infer<typeof unreadNotifications>;

export const notificationIdParam = z.uuid();
