import type { Platform, PricingResponse, TargetKind } from '@engagement-exchange/contracts';
import { getTranslations } from 'next-intl/server';
import { LocaleLink } from '@/i18n/locale-link';
import { feeFor, formatMinor } from '@/lib/money';

export const tierSteps = [1n, 2n, 3n] as const;

export const tierRewardOf = (pricing: PricingResponse, kind: TargetKind, tier: number): bigint =>
  BigInt(pricing.rewardMin[kind === 'like' ? 'like' : 'follow'].amountMinor) *
  (tierSteps[tier] ?? 1n);

interface TierPickerProps {
  readonly pricing: PricingResponse;
  readonly platform: Platform;
  readonly kind: TargetKind;
  readonly tier: number;
}

export async function TierPicker({ pricing, platform, kind, tier }: TierPickerProps) {
  const t = await getTranslations('campaigns.tiers');
  const names = ['basic', 'plus', 'top'] as const;
  return (
    <nav aria-labelledby="tier-title" className="flex flex-col gap-3">
      <div className="flex flex-col gap-1">
        <h2 id="tier-title" className="font-bold">
          {t('title')}
        </h2>
        <p className="text-sm text-muted-foreground">{t('lead')}</p>
      </div>
      <ul className="grid gap-3 md:grid-cols-3">
        {names.map((name, index) => {
          const reward = tierRewardOf(pricing, kind, index);
          const fee = feeFor(reward, pricing.feeRateBps, BigInt(pricing.feeMin.amountMinor));
          const selected = index === tier;
          return (
            <li key={name}>
              <LocaleLink
                href={`/campaigns/new?platform=${platform}&kind=${kind}&tier=${String(index)}`}
                aria-current={selected ? 'page' : undefined}
                className={`flex h-full flex-col gap-2 rounded-2xl border p-4 ${
                  selected ? 'border-primary bg-secondary' : 'border-border bg-card hover:bg-muted'
                }`}
              >
                <span className="font-bold">{t(`${name}.name`)}</span>
                <span className="text-2xl font-bold text-primary">
                  {formatMinor((reward + fee) * 1000n)}
                </span>
                <span className="text-sm text-muted-foreground">{t('perThousand')}</span>
                <span className="text-sm">
                  {t('breakdown', { reward: formatMinor(reward), fee: formatMinor(fee) })}
                </span>
              </LocaleLink>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
