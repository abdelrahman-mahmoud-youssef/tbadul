import { campaignResponse, holdPage, walletResponse } from '@engagement-exchange/contracts';
import { getTranslations } from 'next-intl/server';
import { formatDateTime, formatNumber } from '@/lib/format';
import { formatMinor, formatMoney } from '@/lib/money';
import { serverRequest } from '@/lib/server-api';
import { ShortBalanceLinks } from '@/components/wallet/short-balance-links';
import { CampaignActions } from './campaign-actions';

const progressKeys = ['open', 'reserved', 'held', 'released', 'reversed'] as const;

export async function CampaignDetail({
  id,
  transfer,
}: {
  readonly id: string;
  readonly transfer: boolean;
}) {
  const [t, vocabulary, { campaign }, { wallet }, holds] = await Promise.all([
    getTranslations('campaigns'),
    getTranslations('exchange'),
    serverRequest(campaignResponse, `/campaigns/${id}`),
    serverRequest(walletResponse, '/wallet'),
    serverRequest(holdPage, `/campaigns/${id}/holds?limit=20`),
  ]);
  const shortfall = BigInt(campaign.budget.amountMinor) - BigInt(wallet.campaign.amountMinor);

  return (
    <div className="flex flex-col gap-6">
      <section className="flex flex-col gap-4 rounded-2xl border border-border bg-card p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-xl font-bold">{campaign.title}</h2>
          <span className="rounded-full bg-secondary px-3 py-1 text-sm text-secondary-foreground">
            {vocabulary(`campaignStates.${campaign.state}`)}
          </span>
        </div>
        <p>
          {t('budget')}: {formatMoney(campaign.budget)}
        </p>
        {campaign.state === 'draft' && shortfall > 0n && (
          <div className="flex flex-col gap-2">
            <p className="text-destructive">
              {t('shortfallNotice', { amount: formatMinor(shortfall) })}
            </p>
            <ShortBalanceLinks transfer={transfer} />
          </div>
        )}
        <CampaignActions
          campaignId={campaign.id}
          state={campaign.state}
          copy={{
            fund: t('fund'),
            pause: t('pause'),
            resume: t('resume'),
            cancel: t('cancel'),
            discard: t('discard'),
            working: t('working'),
            cancelConfirm: t('cancelConfirm'),
            confirmCancel: t('confirmCancel'),
            keep: t('keep'),
            refunded: t('refunded', { amount: '{amount}' }),
          }}
        />
      </section>

      <section aria-labelledby="targets-title" className="flex flex-col gap-3">
        <h2 id="targets-title" className="text-lg font-bold">
          {t('targetsTitle')}
        </h2>
        <ul className="flex flex-col gap-3">
          {campaign.targets.map((target) => (
            <li
              key={target.id}
              className="flex flex-col gap-3 rounded-2xl border border-border bg-card p-5"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-bold">{vocabulary(`kinds.${target.kind}`)}</span>
                <span dir="ltr" className="truncate text-muted-foreground">
                  {target.account === undefined ? target.contentUrl : `@${target.account}`}
                </span>
              </div>
              <p className="text-muted-foreground">
                {t('reward')}: {formatMoney(target.reward)} · {t('fee')}: {formatMoney(target.fee)}
              </p>
              <dl className="grid grid-cols-3 gap-2 text-center sm:grid-cols-5">
                {progressKeys.map((key) => (
                  <div key={key} className="rounded-xl bg-muted p-2">
                    <dt className="text-sm text-muted-foreground">{t(key)}</dt>
                    <dd className="text-lg font-bold">{formatNumber(target.progress[key])}</dd>
                  </div>
                ))}
              </dl>
            </li>
          ))}
        </ul>
      </section>

      <section aria-labelledby="holds-title" className="flex flex-col gap-3">
        <h2 id="holds-title" className="text-lg font-bold">
          {t('holdsTitle')}
        </h2>
        {holds.items.length === 0 ? (
          <p className="text-muted-foreground">{t('holdsEmpty')}</p>
        ) : (
          <ul className="flex flex-col divide-y divide-border rounded-2xl border border-border bg-card">
            {holds.items.map((hold) => (
              <li key={hold.id} className="flex flex-wrap justify-between gap-2 p-4">
                <span>{vocabulary(`holdStates.${hold.state}`)}</span>
                <span className="text-muted-foreground">
                  {t('endsOn', { date: formatDateTime(hold.endsAt) })}
                </span>
                <span>{formatMoney(hold.reward)}</span>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
