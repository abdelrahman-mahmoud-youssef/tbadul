import {
  adminPayoutPage,
  adminPayoutResponse,
  type AdminPayout,
} from '@engagement-exchange/contracts';
import { getTranslations } from 'next-intl/server';
import { notFound } from 'next/navigation';
import { Button } from '@/components/ui/button';
import { LocaleLink } from '@/i18n/locale-link';
import { ApiRequestError } from '@/lib/api-error';
import { fieldClass } from '@/lib/field-class';
import { formatDateTime } from '@/lib/format';
import { formatMoney } from '@/lib/money';
import { failPayout, settlePayout } from './admin-actions';
import { adminRead, TwoFactorRequired, type AdminRead } from './admin-read';
import { AdminNotice } from './user-admin';

const card = 'flex flex-col gap-4 rounded-2xl border border-border bg-card p-5';

export async function PayoutQueue({ all }: { readonly all: boolean }) {
  const [t, vocabulary, read] = await Promise.all([
    getTranslations('adminPayouts'),
    getTranslations('exchange'),
    adminRead(adminPayoutPage, `/admin/payouts?limit=50${all ? '' : '&state=requested'}`),
  ]);
  if (!read.ok) return <TwoFactorRequired />;

  return (
    <div className="flex flex-col gap-6">
      <p className="text-muted-foreground">{t('lead')}</p>
      <nav aria-label={t('filterLabel')}>
        <ul className="flex flex-wrap gap-2">
          {(
            [
              ['open', '/admin/payouts', !all],
              ['all', '/admin/payouts?all=1', all],
            ] as const
          ).map(([key, href, current]) => (
            <li key={key}>
              <LocaleLink
                href={href}
                aria-current={current ? 'page' : undefined}
                className={`flex min-h-touch items-center rounded-full px-4 font-medium ${
                  current
                    ? 'bg-secondary text-secondary-foreground'
                    : 'text-muted-foreground hover:bg-muted hover:text-foreground'
                }`}
              >
                {t(key)}
              </LocaleLink>
            </li>
          ))}
        </ul>
      </nav>
      {read.value.items.length === 0 ? (
        <p className="text-muted-foreground">{t('empty')}</p>
      ) : (
        <ul className="flex flex-col divide-y divide-border rounded-2xl border border-border bg-card">
          {read.value.items.map((payout) => (
            <li key={payout.id} className="flex flex-wrap items-center justify-between gap-3 p-4">
              <div className="flex flex-col gap-1">
                <span className="font-bold">{formatMoney(payout.amount)}</span>
                <span className="text-sm text-muted-foreground">
                  {vocabulary(`payoutChannels.${payout.channel}`)}{' '}
                  <span dir="ltr">{payout.destination}</span> · {formatDateTime(payout.createdAt)}
                </span>
                {payout.firstWithdrawal && (
                  <span className="text-sm text-primary">{t('firstWithdrawal')}</span>
                )}
              </div>
              <div className="flex items-center gap-3">
                <span className="text-sm">{vocabulary(`payoutStates.${payout.state}`)}</span>
                <LocaleLink
                  href={`/admin/payouts/${payout.id}`}
                  className="flex min-h-touch items-center rounded-full border border-border px-4 font-medium hover:bg-muted"
                >
                  {t('openRequest')}
                </LocaleLink>
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

const readPayout = async (id: string): Promise<AdminRead<AdminPayout>> => {
  try {
    const read = await adminRead(adminPayoutResponse, `/admin/payouts/${id}`);
    return read.ok ? { ok: true, value: read.value.payout } : read;
  } catch (error) {
    if (error instanceof ApiRequestError && error.error.code === 'payout_not_found') notFound();
    throw error;
  }
};

interface PayoutDetailProps {
  readonly id: string;
  readonly done: string | undefined;
  readonly error: string | undefined;
}

export async function PayoutDetail({ id, done, error }: PayoutDetailProps) {
  const [t, vocabulary, read] = await Promise.all([
    getTranslations('adminPayouts'),
    getTranslations('exchange'),
    readPayout(id),
  ]);
  if (!read.ok) return <TwoFactorRequired />;
  const payout = read.value;
  const facts = [
    ['user', payout.userEmail, 'ltr'],
    ['amount', formatMoney(payout.amount), undefined],
    ['channel', vocabulary(`payoutChannels.${payout.channel}`), undefined],
    ['destination', payout.destination, 'ltr'],
    ['state', vocabulary(`payoutStates.${payout.state}`), undefined],
    ['requestedAt', formatDateTime(payout.createdAt), undefined],
    ...(payout.decidedAt === undefined
      ? []
      : [['decidedAt', formatDateTime(payout.decidedAt), undefined] as const]),
    ...(payout.reference === undefined ? [] : [['reference', payout.reference, 'ltr'] as const]),
    ...(payout.failureReason === undefined
      ? []
      : [['failureReason', payout.failureReason, undefined] as const]),
  ] as const;

  return (
    <div className="flex flex-col gap-6">
      <AdminNotice
        done={done}
        error={error}
        doneCopy={{ settled: t('done.settled'), failed: t('done.failed') }}
      />
      <section aria-labelledby="payout-facts" className={card}>
        <h2 id="payout-facts" className="text-lg font-bold">
          {payout.firstWithdrawal ? t('firstWithdrawal') : t('factsTitle')}
        </h2>
        <dl className="grid gap-3 sm:grid-cols-2">
          {facts.map(([key, value, direction]) => (
            <div key={key} className="flex flex-col gap-1">
              <dt className="text-sm text-muted-foreground">{t(key)}</dt>
              <dd className="font-medium" dir={direction}>
                {value}
              </dd>
            </div>
          ))}
        </dl>
      </section>
      {payout.state === 'requested' && (
        <div className="grid gap-4 lg:grid-cols-2">
          <form action={settlePayout} className={card}>
            <input type="hidden" name="payoutId" value={payout.id} />
            <h2 className="text-lg font-bold">{t('settleTitle')}</h2>
            <p className="text-muted-foreground">{t('settleLead')}</p>
            <label htmlFor="payout-reference" className="font-medium">
              {t('referenceLabel')}
            </label>
            <input
              id="payout-reference"
              name="reference"
              dir="ltr"
              required
              maxLength={100}
              autoComplete="off"
              className={`${fieldClass} text-start`}
            />
            <Button type="submit" size="lg">
              {t('settle')}
            </Button>
          </form>
          <form action={failPayout} className={card}>
            <input type="hidden" name="payoutId" value={payout.id} />
            <h2 className="text-lg font-bold">{t('failTitle')}</h2>
            <p className="text-muted-foreground">{t('failLead')}</p>
            <label htmlFor="payout-reason" className="font-medium">
              {t('reasonLabel')}
            </label>
            <input
              id="payout-reason"
              name="reason"
              required
              maxLength={500}
              autoComplete="off"
              className={fieldClass}
            />
            <Button type="submit" size="lg" variant="outline">
              {t('fail')}
            </Button>
          </form>
        </div>
      )}
    </div>
  );
}
