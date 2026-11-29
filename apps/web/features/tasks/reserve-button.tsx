'use client';

import type { ErrorCode } from '@engagement-exchange/contracts';
import { useRouter } from 'next/navigation';
import { useId, useState, useTransition } from 'react';
import { useErrorCopy } from '@/components/states/error-copy';
import { Button } from '@/components/ui/button';
import { ApiRequestError } from '@/lib/api-error';

export interface PerformerAccount {
  readonly claimId: string;
  readonly handle: string;
}

export interface ReserveCopy {
  readonly reserve: string;
  readonly reserving: string;
  readonly performAs: string;
}

interface ReserveButtonProps {
  readonly targetId: string;
  readonly accounts: readonly PerformerAccount[];
  readonly tasksPath: string;
  readonly copy: ReserveCopy;
}

export function ReserveButton({ targetId, accounts, tasksPath, copy }: ReserveButtonProps) {
  const router = useRouter();
  const errors = useErrorCopy();
  const id = useId();
  const [claimId, setClaimId] = useState(accounts[0]?.claimId ?? '');
  const [failure, setFailure] = useState<ErrorCode | null>(null);
  const [pending, startTransition] = useTransition();

  const reserve = () => {
    startTransition(async () => {
      const [{ apiRequest, slowCallTimeoutMs }, { reservationResponse }] = await Promise.all([
        import('@/lib/api-client'),
        import('@engagement-exchange/contracts'),
      ]);
      try {
        const reserved = await apiRequest(reservationResponse, `/tasks/${targetId}/reservations`, {
          method: 'POST',
          body: { claimId },
          timeoutMs: slowCallTimeoutMs,
        });
        router.push(`${tasksPath}/${reserved.reservation.id}`);
      } catch (error) {
        setFailure(error instanceof ApiRequestError ? error.error.code : 'internal');
      }
    });
  };

  return (
    <div className="flex flex-col gap-2">
      {accounts.length > 1 && (
        <div className="flex flex-col gap-1">
          <label htmlFor={`${id}-account`} className="text-sm font-medium">
            {copy.performAs}
          </label>
          <select
            id={`${id}-account`}
            dir="ltr"
            value={claimId}
            onChange={(event) => {
              setClaimId(event.target.value);
            }}
            className="min-h-touch rounded-lg border border-input bg-card px-3 text-start"
          >
            {accounts.map((account) => (
              <option key={account.claimId} value={account.claimId}>
                @{account.handle}
              </option>
            ))}
          </select>
        </div>
      )}
      <Button size="lg" disabled={pending} onClick={reserve}>
        {pending ? copy.reserving : copy.reserve}
      </Button>
      <p role="status" className="text-destructive empty:hidden">
        {failure === null ? '' : errors.codes[failure]}
      </p>
    </div>
  );
}
