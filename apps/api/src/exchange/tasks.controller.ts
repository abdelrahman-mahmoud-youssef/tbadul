import {
  reservationIdParam,
  reservationListQuery,
  reservationPage,
  reservationResponse,
  reserveTaskRequest,
  submitTaskResponse,
  targetIdParam,
  taskListQuery,
  taskPage,
  type ReservationListQuery,
  type ReservationPage,
  type ReservationResponse,
  type ReserveTaskRequest,
  type SubmitTaskResponse,
  type TaskListQuery,
  type TaskPage,
} from '@engagement-exchange/contracts';
import type { Exchange, ReservationView } from '@engagement-exchange/exchange';
import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Inject,
  Param,
  Post,
  Query,
  SerializeOptions,
} from '@nestjs/common';
import { Caller, type Principal } from '../auth/session.ts';
import { ApiError, iso } from '../http/errors.ts';
import { RateLimited } from '../http/rate-limit.ts';
import type { Api } from '../core/compose.ts';
import { API } from '../core/tokens.ts';
import { EXCHANGE } from './exchange.token.ts';
import { taskFailure } from './failures.ts';
import { nextCursor, presentReservation, presentTask } from './present.ts';

@Controller()
export class TasksController {
  private readonly exchange: Exchange;
  private readonly feedFilters: boolean;

  constructor(@Inject(EXCHANGE) exchange: Exchange, @Inject(API) api: Api) {
    this.exchange = exchange;
    this.feedFilters = api.features.feedFilters;
  }

  private async view(id: string, caller: Principal): Promise<ReservationView> {
    const found = await this.exchange.tasks.reservation(id, caller.userId);
    if (!found.ok) throw taskFailure(found.error);
    return found.value;
  }

  @Get('tasks')
  @SerializeOptions({ schema: taskPage })
  async feed(
    @Caller() caller: Principal,
    @Query({ schema: taskListQuery }) query: TaskListQuery,
  ): Promise<TaskPage> {
    const tasks = await this.exchange.tasks.feed({
      userId: caller.userId,
      limit: query.limit,
      ...(query.kind !== undefined && { kind: query.kind }),
      ...(query.platform !== undefined && { platform: query.platform }),
      ...(this.feedFilters && query.sort !== undefined && { sort: query.sort }),
    });
    return { items: tasks.map(presentTask) };
  }

  @Post('tasks/:targetId/reservations')
  @RateLimited('reserve-task')
  @SerializeOptions({ schema: reservationResponse })
  async reserve(
    @Caller() caller: Principal,
    @Param('targetId', { schema: targetIdParam }) targetId: string,
    @Body({ schema: reserveTaskRequest }) body: ReserveTaskRequest,
  ): Promise<ReservationResponse> {
    const reserved = await this.exchange.tasks.reserve({
      userId: caller.userId,
      targetId,
      claimId: body.claimId,
    });
    if (!reserved.ok) throw taskFailure(reserved.error);
    return { reservation: presentReservation(await this.view(reserved.value.id, caller)) };
  }

  @Get('reservations')
  @SerializeOptions({ schema: reservationPage })
  async reservations(
    @Caller() caller: Principal,
    @Query({ schema: reservationListQuery }) query: ReservationListQuery,
  ): Promise<ReservationPage> {
    const views = await this.exchange.tasks.reservations({
      userId: caller.userId,
      limit: query.limit,
      ...(query.state !== undefined && { state: query.state }),
      ...(query.cursor !== undefined && { before: query.cursor }),
    });
    return { items: views.map(presentReservation), ...nextCursor(views, query.limit) };
  }

  @Get('reservations/:id')
  @SerializeOptions({ schema: reservationResponse })
  async reservation(
    @Caller() caller: Principal,
    @Param('id', { schema: reservationIdParam }) id: string,
  ): Promise<ReservationResponse> {
    return { reservation: presentReservation(await this.view(id, caller)) };
  }

  @Post('reservations/:id/submit')
  @HttpCode(200)
  @RateLimited('submit-task')
  @SerializeOptions({ schema: submitTaskResponse })
  async submit(
    @Caller() caller: Principal,
    @Param('id', { schema: reservationIdParam }) id: string,
  ): Promise<SubmitTaskResponse> {
    const submitted = await this.exchange.tasks.submit(id, caller.userId);
    if (!submitted.ok) throw taskFailure(submitted.error);
    const { outcome, nextAllowedAt } = submitted.value;
    if (outcome === 'source_error') throw new ApiError({ code: 'source_unavailable' });
    return {
      outcome,
      reservation: presentReservation(await this.view(id, caller)),
      nextAllowedAt: iso(nextAllowedAt),
    };
  }

  @Delete('reservations/:id')
  @SerializeOptions({ schema: reservationResponse })
  async cancel(
    @Caller() caller: Principal,
    @Param('id', { schema: reservationIdParam }) id: string,
  ): Promise<ReservationResponse> {
    const cancelled = await this.exchange.tasks.cancel(id, caller.userId);
    if (!cancelled.ok) throw taskFailure(cancelled.error);
    return { reservation: presentReservation(await this.view(id, caller)) };
  }
}
