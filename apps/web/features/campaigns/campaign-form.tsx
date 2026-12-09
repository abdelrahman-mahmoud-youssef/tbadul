import {
  errorCode,
  type ErrorCode,
  type Platform,
  type PricingResponse,
  type TargetKind,
} from '@engagement-exchange/contracts';
import { Plus, Trash2 } from 'lucide-react';
import { getTranslations } from 'next-intl/server';
import { buttonVariants } from '@/components/ui/button';
import { LocaleLink } from '@/i18n/locale-link';
import { formatNumber } from '@/lib/format';
import { formatMoney, poundsOf } from '@/lib/money';
import { ShortBalanceLinks } from '@/components/wallet/short-balance-links';
import { CampaignSummary } from './campaign-summary';
import { createCampaign } from './create-campaign-action';

const maxTargets = 5;

const inputClass =
  'min-h-touch w-full rounded-lg border border-input bg-card px-3 text-start text-base text-foreground outline-none focus-visible:ring-3 focus-visible:ring-ring/50';

interface CampaignFormProps {
  readonly targets: number;
  readonly error: string | undefined;
  readonly platform: Platform;
  readonly campaignMinor: string;
  readonly transfer: boolean;
  readonly pricing: PricingResponse;
  readonly kind: TargetKind;
  readonly tier: number;
  readonly rewardMinor: bigint;
}

const knownError = (
  value: string | undefined,
): ErrorCode | 'invalid_reward' | 'telegram_bot_not_admin' | undefined => {
  if (value === 'invalid_reward' || value === 'telegram_bot_not_admin') return value;
  const parsed = errorCode.safeParse(value);
  return parsed.success ? parsed.data : undefined;
};

export async function CampaignForm({
  targets,
  error,
  platform,
  campaignMinor,
  transfer,
  pricing,
  kind,
  tier,
  rewardMinor,
}: CampaignFormProps) {
  const [t, names, vocabulary, errors] = await Promise.all([
    getTranslations('campaigns'),
    getTranslations('platforms'),
    getTranslations('exchange'),
    getTranslations('errors'),
  ]);
  const service = `platform=${platform}&kind=${kind}&tier=${String(tier)}`;
  const rewardPounds = poundsOf(rewardMinor);
  const count = Math.min(Math.max(targets, 1), maxTargets);
  const failure = knownError(error);
  const likes = platform === 'tiktok';
  const hint = [
    names(`${platform}.accountHint`),
    ...(likes ? [t('urlHint')] : []),
    t('rewardHint', { min: formatMoney(pricing.rewardMin.follow) }),
  ].join(' ');

  return (
    <form key={service} action={createCampaign} className="flex flex-col gap-6">
      <input type="hidden" name="targets" value={count} />
      <input type="hidden" name="platform" value={platform} />
      <div className="flex flex-col gap-2">
        <label htmlFor="campaign-title" className="font-medium">
          {t('titleLabel')}
        </label>
        <input id="campaign-title" name="title" required maxLength={120} className={inputClass} />
      </div>

      {Array.from({ length: count }, (_, index) => {
        const prefix = `target-${String(index)}`;
        return (
          <fieldset
            key={prefix}
            className="flex flex-col gap-4 rounded-2xl border border-border bg-card p-5"
          >
            <legend className="px-1 font-bold">
              {t('targetHeading', { number: formatNumber(index + 1) })}
            </legend>
            <div className="flex flex-col gap-2">
              <label htmlFor={`${prefix}-kind`} className="font-medium">
                {t('kindLabel')}
              </label>
              <select
                id={`${prefix}-kind`}
                name={`kind-${String(index)}`}
                defaultValue={kind}
                className={inputClass}
              >
                <option value="follow">{vocabulary('kinds.follow')}</option>
                {likes && <option value="like">{vocabulary('kinds.like')}</option>}
              </select>
            </div>
            <div className="flex flex-col gap-2">
              <label htmlFor={`${prefix}-value`} className="font-medium">
                {t('accountLabel')}
              </label>
              <input
                id={`${prefix}-value`}
                name={`value-${String(index)}`}
                dir="ltr"
                required
                autoComplete="off"
                autoCapitalize="none"
                spellCheck={false}
                maxLength={500}
                aria-describedby={`${prefix}-hint`}
                className={inputClass}
              />
              <p id={`${prefix}-hint`} className="text-sm text-muted-foreground">
                {hint}
              </p>
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="flex flex-col gap-2">
                <label htmlFor={`${prefix}-slots`} className="font-medium">
                  {t('slotsLabel')}
                </label>
                <input
                  id={`${prefix}-slots`}
                  name={`slots-${String(index)}`}
                  type="number"
                  inputMode="numeric"
                  required
                  min={1}
                  max={100_000}
                  defaultValue={10}
                  className={inputClass}
                />
              </div>
              <div className="flex flex-col gap-2">
                <label htmlFor={`${prefix}-reward`} className="font-medium">
                  {t('rewardLabel')}
                </label>
                <input
                  id={`${prefix}-reward`}
                  name={`reward-${String(index)}`}
                  dir="ltr"
                  inputMode="decimal"
                  autoComplete="off"
                  pattern="\d{1,12}([.,]\d{1,2})?"
                  defaultValue={rewardPounds}
                  className={inputClass}
                />
              </div>
            </div>
          </fieldset>
        );
      })}

      <div className="flex flex-wrap gap-2">
        {count < maxTargets && (
          <LocaleLink
            href={`/campaigns/new?${service}&targets=${String(count + 1)}`}
            className={buttonVariants({ variant: 'outline' })}
          >
            <Plus aria-hidden="true" />
            {t('addTarget')}
          </LocaleLink>
        )}
        {count > 1 && (
          <LocaleLink
            href={`/campaigns/new?${service}&targets=${String(count - 1)}`}
            className={buttonVariants({ variant: 'ghost' })}
          >
            <Trash2 aria-hidden="true" />
            {t('removeTarget')}
          </LocaleLink>
        )}
      </div>

      <section
        aria-labelledby="campaign-summary"
        className="flex flex-col gap-2 rounded-2xl border border-border bg-card p-5"
      >
        <h2 id="campaign-summary" className="text-lg font-bold">
          {t('summaryTitle')}
        </h2>
        <CampaignSummary
          pricing={{
            feeRateBps: pricing.feeRateBps,
            feeMinMinor: pricing.feeMin.amountMinor,
            rewardMinMinor: {
              follow: pricing.rewardMin.follow.amountMinor,
              like: pricing.rewardMin.like.amountMinor,
            },
          }}
          availableMinor={campaignMinor}
          shortActions={<ShortBalanceLinks transfer={transfer} />}
          copy={{
            rewardsTotal: t('rewardsTotal'),
            feesTotal: t('feesTotal'),
            total: t('total'),
            walletBalance: t('walletBalance'),
            shortfall: t('shortfall'),
          }}
        />
      </section>

      {failure !== undefined && (
        <p role="alert" className="text-destructive">
          {failure === 'invalid_reward'
            ? t('invalidReward')
            : failure === 'telegram_bot_not_admin'
              ? t('telegramBotNotAdmin')
              : errors(failure)}
        </p>
      )}
      <button type="submit" className={buttonVariants({ size: 'lg' })}>
        {t('save')}
      </button>
    </form>
  );
}
