'use client';

import { useEffect, useRef, useState, type ReactNode } from 'react';
import { feeFor, formatMinor, minorFromPounds } from '@/lib/money';

export interface SummaryPricing {
  readonly feeRateBps: number;
  readonly feeMinMinor: string;
  readonly rewardMinMinor: Readonly<Record<'follow' | 'like', string>>;
}

export interface SummaryCopy {
  readonly rewardsTotal: string;
  readonly feesTotal: string;
  readonly total: string;
  readonly walletBalance: string;
  readonly shortfall: string;
}

interface Totals {
  readonly rewards: bigint;
  readonly fees: bigint;
}

const text = (data: FormData, name: string): string => {
  const value = data.get(name);
  return typeof value === 'string' ? value : '';
};

const totalsOf = (form: HTMLFormElement, pricing: SummaryPricing): Totals => {
  const data = new FormData(form);
  const count = Number(data.get('targets'));
  let rewards = 0n;
  let fees = 0n;
  for (let index = 0; index < count; index += 1) {
    const kind = data.get(`kind-${String(index)}`) === 'like' ? 'like' : 'follow';
    const minimum = BigInt(pricing.rewardMinMinor[kind]);
    const typed = minorFromPounds(text(data, `reward-${String(index)}`));
    const reward = typed !== undefined && typed >= minimum ? typed : minimum;
    const slots = BigInt(Number.parseInt(text(data, `slots-${String(index)}`), 10) || 0);
    rewards += reward * slots;
    fees += feeFor(reward, pricing.feeRateBps, BigInt(pricing.feeMinMinor)) * slots;
  }
  return { rewards, fees };
};

interface CampaignSummaryProps {
  readonly pricing: SummaryPricing;
  readonly availableMinor: string;
  readonly shortActions: ReactNode;
  readonly copy: SummaryCopy;
}

export function CampaignSummary({
  pricing,
  availableMinor,
  shortActions,
  copy,
}: CampaignSummaryProps) {
  const list = useRef<HTMLDListElement>(null);
  const [totals, setTotals] = useState<Totals>({ rewards: 0n, fees: 0n });

  useEffect(() => {
    const form = list.current?.closest('form');
    if (form === null || form === undefined) return;
    const update = () => {
      setTotals(totalsOf(form, pricing));
    };
    update();
    form.addEventListener('input', update);
    return () => {
      form.removeEventListener('input', update);
    };
  }, [pricing]);

  const total = totals.rewards + totals.fees;
  const available = BigInt(availableMinor);
  const rows: readonly (readonly [string, bigint, string?])[] = [
    [copy.rewardsTotal, totals.rewards],
    [copy.feesTotal, totals.fees],
    [copy.total, total, 'font-bold'],
    [copy.walletBalance, available],
    ...(total > available
      ? [[copy.shortfall, total - available, 'text-destructive'] as const]
      : []),
  ];

  return (
    <div className="flex flex-col gap-3">
      <dl ref={list} aria-live="polite" className="grid grid-cols-[1fr_auto] gap-x-4 gap-y-1">
        {rows.map(([label, minor, tone]) => (
          <div key={label} className={`contents ${tone ?? ''}`}>
            <dt>{label}</dt>
            <dd>{formatMinor(minor)}</dd>
          </div>
        ))}
      </dl>
      {total > available && shortActions}
    </div>
  );
}
