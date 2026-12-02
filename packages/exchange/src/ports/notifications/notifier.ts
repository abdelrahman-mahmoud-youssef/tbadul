export const notificationKinds = [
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
] as const;
export type NotificationKind = (typeof notificationKinds)[number];

export interface NotificationDraft {
  readonly userId: string;
  readonly kind: NotificationKind;
  readonly key: string;
  readonly amountMinor?: bigint;
  readonly reason?: string;
  readonly subjectId?: string;
  readonly title?: string;
}

export interface Notifier {
  notify(draft: NotificationDraft): Promise<void>;
}

export interface Notification {
  readonly id: string;
  readonly kind: NotificationKind;
  readonly amountMinor: bigint | null;
  readonly reason: string | null;
  readonly subjectId: string | null;
  readonly title: string | null;
  readonly createdAt: number;
  readonly readAt: number | null;
}

export interface NotificationInbox {
  list(userId: string, limit: number, before?: string): Promise<readonly Notification[]>;
  unread(userId: string): Promise<number>;
  markRead(userId: string, id: string, at: number): Promise<boolean>;
  markAllRead(userId: string, at: number): Promise<number>;
}
