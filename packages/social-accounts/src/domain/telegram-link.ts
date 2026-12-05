import type { UserId } from './ids.ts';

export interface LinkCode {
  readonly code: string;
  readonly userId: UserId;
  readonly createdAt: number;
  readonly expiresAt: number;
}

export interface TelegramStart {
  readonly updateId: number;
  readonly code: string;
  readonly telegramUserId: string;
  readonly username?: string;
}

export const linkRefusals = [
  'code_unknown',
  'code_used',
  'code_expired',
  'account_owned_elsewhere',
  'account_already_linked',
  'limit_reached',
] as const;

export type LinkRefusal = (typeof linkRefusals)[number];
