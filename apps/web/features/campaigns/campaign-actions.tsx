'use client';

import type { CampaignState, ErrorCode } from '@engagement-exchange/contracts';
import { useRouter } from 'next/navigation';
import { useState, useTransition } from 'react';
import { useErrorCopy } from '@/components/states/error-copy';
import { Button } from '@/components/ui/button';
import { ApiRequestError } from '@/lib/api-error';
import { formatMoney } from '@/lib/money';

type Action = 'fund' | 'pause' | 'resume' | 'cancel' | 'discard';

export interface CampaignActionsCopy {
  readonly fund: string;
  readonly pause: string;
  readonly resume: string;
  readonly cancel: string;
  readonly discard: string;
  readonly working: string;
  readonly cancelConfirm: string;
  readonly confirmCancel: string;
  readonly keep: string;
  readonly refunded: string;
}

const allowed: Readonly<Record<CampaignState, readonly Action[]>> = {
  draft: ['fund', 'discard'],
  active: ['pause', 'cancel'],
  paused: ['resume', 'cancel'],
  suspended: ['cancel'],
  cancelling: [],
  cancelled: [],
  completed: [],
};

interface CampaignActionsProps {
  readonly campaignId: string;
  readonly state: CampaignState;
  readonly copy: CampaignActionsCopy;
}

export function CampaignActions({ campaignId, state, copy }: CampaignActionsProps) {
  const router = useRouter();
  const errors = useErrorCopy();
  const [confirming, setConfirming] = useState(false);
  const [message, setMessage] = useState<{ kind: 'done' | 'failed'; text: string } | null>(null);
  const [pending, startTransition] = useTransition();

  const run = (action: Action) => {
    setConfirming(false);
    startTransition(async () => {
      const [{ apiRequest }, contracts] = await Promise.all([
        import('@/lib/api-client'),
        import('@engagement-exchange/contracts'),
      ]);
      const path = `/campaigns/${campaignId}` as const;
      try {
        if (action === 'cancel') {
          const cancelled = await apiRequest(contracts.cancelCampaignResponse, `${path}/cancel`, {
            method: 'POST',
          });
          setMessage({
            kind: 'done',
            text: copy.refunded.replace('{amount}', formatMoney(cancelled.refunded)),
          });
        } else if (action === 'discard') {
          await apiRequest(contracts.campaignResponse, path, { method: 'DELETE' });
        } else if (action === 'fund') {
          await apiRequest(contracts.fundCampaignResponse, `${path}/fund`, { method: 'POST' });
        } else {
          await apiRequest(contracts.campaignResponse, `${path}/${action}`, { method: 'POST' });
        }
        router.refresh();
      } catch (error) {
        const code: ErrorCode = error instanceof ApiRequestError ? error.error.code : 'internal';
        setMessage({ kind: 'failed', text: errors.codes[code] });
      }
    });
  };

  const actions = allowed[state];
  return (
    <div className="flex flex-col gap-3">
      {actions.length > 0 && (
        <div className="flex flex-wrap gap-2">
          {actions.map((action) => (
            <Button
              key={action}
              variant={action === 'fund' || action === 'resume' ? 'default' : 'outline'}
              size="lg"
              disabled={pending}
              onClick={() => {
                if (action === 'cancel') setConfirming(true);
                else run(action);
              }}
            >
              {pending ? copy.working : copy[action]}
            </Button>
          ))}
        </div>
      )}
      {confirming && (
        <div role="alert" className="flex flex-col gap-3 rounded-2xl border border-destructive p-4">
          <p>{copy.cancelConfirm}</p>
          <div className="flex flex-wrap gap-2">
            <Button
              size="lg"
              onClick={() => {
                run('cancel');
              }}
            >
              {copy.confirmCancel}
            </Button>
            <Button
              size="lg"
              variant="outline"
              onClick={() => {
                setConfirming(false);
              }}
            >
              {copy.keep}
            </Button>
          </div>
        </div>
      )}
      <p
        role="status"
        className={`empty:hidden ${message?.kind === 'failed' ? 'text-destructive' : 'text-primary'}`}
      >
        {message?.text ?? ''}
      </p>
    </div>
  );
}
