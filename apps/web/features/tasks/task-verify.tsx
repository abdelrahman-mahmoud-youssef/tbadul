'use client';

import type { ErrorCode } from '@engagement-exchange/contracts';
import { useRouter } from 'next/navigation';
import { useState, useTransition } from 'react';
import { useErrorCopy } from '@/components/states/error-copy';
import { Button } from '@/components/ui/button';
import { formatRemaining, useCooldown } from '@/lib/use-cooldown';
import { useSlowHint } from '@/lib/use-slow-hint';
import { ApiRequestError, isTimeout } from '@/lib/api-error';

type Outcome = 'not_following' | 'private' | 'not_found';

export interface TaskVerifyCopy {
  readonly verify: string;
  readonly verifying: string;
  readonly slow: string;
  readonly waitLabel: string;
  readonly cancel: string;
  readonly outcomes: Readonly<Record<Outcome, string>>;
}

interface TaskVerifyProps {
  readonly reservationId: string;
  readonly waitMs: number;
  readonly copy: TaskVerifyCopy;
}

const slowAfterMs = 4000;

export function TaskVerify({ reservationId, waitMs, copy }: TaskVerifyProps) {
  const router = useRouter();
  const errors = useErrorCopy();
  const [notice, setNotice] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const cooldown = useCooldown(waitMs);
  const slow = useSlowHint(pending, slowAfterMs);
  const waiting = cooldown.remaining !== null && cooldown.remaining > 0;

  const call = (action: 'submit' | 'cancel') => {
    startTransition(async () => {
      const [{ apiRequest, slowCallTimeoutMs }, contracts] = await Promise.all([
        import('@/lib/api-client'),
        import('@engagement-exchange/contracts'),
      ]);
      try {
        if (action === 'cancel') {
          await apiRequest(contracts.reservationResponse, `/reservations/${reservationId}`, {
            method: 'DELETE',
          });
        } else {
          let serverOffset = 0;
          const result = await apiRequest(
            contracts.submitTaskResponse,
            `/reservations/${reservationId}/submit`,
            {
              method: 'POST',
              timeoutMs: slowCallTimeoutMs,
              onServerTime: (serverMs) => {
                serverOffset = serverMs - Date.now();
              },
            },
          );
          if (result.outcome !== 'verified') {
            setNotice(copy.outcomes[result.outcome]);
            cooldown.start(
              Math.max(0, Date.parse(result.nextAllowedAt) - (Date.now() + serverOffset)),
            );
          }
        }
        router.refresh();
      } catch (error) {
        const code: ErrorCode =
          error instanceof ApiRequestError
            ? error.error.code
            : isTimeout(error)
              ? 'source_unavailable'
              : 'internal';
        if (error instanceof ApiRequestError && error.error.code === 'cooldown_active') {
          cooldown.start(error.error.details.waitMs);
        }
        setNotice(errors.codes[code]);
      }
    });
  };

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap gap-2">
        <Button
          size="lg"
          disabled={pending || waiting}
          onClick={() => {
            call('submit');
          }}
        >
          {pending ? copy.verifying : copy.verify}
        </Button>
        <Button
          size="lg"
          variant="outline"
          disabled={pending}
          onClick={() => {
            call('cancel');
          }}
        >
          {copy.cancel}
        </Button>
      </div>
      {waiting && (
        <p className="text-muted-foreground">
          {copy.waitLabel.replace('{time}', formatRemaining(cooldown.remaining))}
        </p>
      )}
      {slow && <p className="text-muted-foreground">{copy.slow}</p>}
      <p role="status" className="empty:hidden">
        {notice ?? ''}
      </p>
    </div>
  );
}
