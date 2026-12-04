import { z } from 'zod';
import { cursorPage, moneyJson, pageOf } from './money.ts';
import {
  holdState,
  isoTime,
  platform,
  reservationState,
  resolutionReason,
  reversalReason,
  targetKind,
  verifyOutcome,
} from './vocabulary.ts';

export const taskSort = z.enum(['fair', 'reward']);
export type TaskSort = z.infer<typeof taskSort>;

export const taskListQuery = cursorPage.extend({
  kind: targetKind.optional(),
  platform: platform.optional(),
  sort: taskSort.optional(),
});
export type TaskListQuery = z.infer<typeof taskListQuery>;

export const openTask = z.object({
  targetId: z.uuid(),
  kind: targetKind,
  platform,
  account: z.string().optional(),
  contentUrl: z.string().optional(),
  reward: moneyJson,
  slotsOpen: z.number().int().positive(),
});
export type OpenTask = z.infer<typeof openTask>;

export const taskPage = pageOf(openTask);
export type TaskPage = z.infer<typeof taskPage>;

export const targetIdParam = z.uuid();

export const reserveTaskRequest = z.object({ claimId: z.uuid() });
export type ReserveTaskRequest = z.infer<typeof reserveTaskRequest>;

export const reservationHold = z.object({
  state: holdState,
  endsAt: isoTime,
  resolutionReason: resolutionReason.optional(),
});
export type ReservationHold = z.infer<typeof reservationHold>;

export const reservation = z.object({
  platform: platform.default('tiktok'),
  id: z.uuid(),
  targetId: z.uuid(),
  kind: targetKind,
  state: reservationState,
  account: z.string().optional(),
  contentUrl: z.string().optional(),
  reward: moneyJson,
  reservedAt: isoTime,
  expiresAt: isoTime,
  nextSubmitAt: isoTime.optional(),
  hold: reservationHold.optional(),
  reversalReason: reversalReason.optional(),
});
export type Reservation = z.infer<typeof reservation>;

export const reservationIdParam = z.uuid();

export const reservationResponse = z.object({ reservation });
export type ReservationResponse = z.infer<typeof reservationResponse>;

export const reservationListQuery = cursorPage.extend({ state: reservationState.optional() });
export type ReservationListQuery = z.infer<typeof reservationListQuery>;

export const reservationPage = pageOf(reservation);
export type ReservationPage = z.infer<typeof reservationPage>;

export const submitTaskRequest = z.object({ text: z.string().trim().min(1).max(500).optional() });
export type SubmitTaskRequest = z.infer<typeof submitTaskRequest>;

export const submitTaskResponse = z.object({
  outcome: verifyOutcome,
  reservation,
  nextAllowedAt: isoTime,
});
export type SubmitTaskResponse = z.infer<typeof submitTaskResponse>;
