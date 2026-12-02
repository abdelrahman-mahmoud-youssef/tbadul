import { errorCode, payoutChannel, payoutPage } from '@engagement-exchange/contracts';
import { getTranslations } from 'next-intl/server';
import { Button } from '@/components/ui/button';
import { fieldClass } from '@/lib/field-class';
import { formatDateTime } from '@/lib/format';
import { formatMoney } from '@/lib/money';
import { serverRequest } from '@/lib/server-api';
import { requestWithdrawal } from './withdraw-action';

interface WithdrawalsProps {
  readonly done: string | undefined;
  readonly error: string | undefined;
}

export async function Withdrawals({ done, error }: WithdrawalsProps) {
  const [t, vocabulary, errors, page] = await Promise.all([
    getTranslations('withdrawals'),
    getTranslations('exchange'),
    getTranslations('errors'),
    serverRequest(payoutPage, '/wallet/payouts?limit=20'),
  ]);
  const failure = errorCode.safeParse(error);
  const notice =
    error === 'invalid_amount'
      ? t('invalidAmount')
      : failure.success
        ? errors(failure.data)
        : done === 'requested'
          ? t('requested')
          : '';
  const open = page.items.some((payout) => payout.state === 'requested');

  return (
    <section aria-labelledby="withdraw-title" className="flex flex-col gap-4">
      <h2 id="withdraw-title" className="text-lg font-bold">
        {t('title')}
      </h2>
      <p className="text-muted-foreground">{t('lead')}</p>
      <p
        role="status"
        className={`empty:hidden ${error === undefined ? 'text-primary' : 'text-destructive'}`}
      >
        {notice}
      </p>
      {open ? (
        <p className="rounded-2xl border border-border bg-card p-5">{t('openNotice')}</p>
      ) : (
        <form
          action={requestWithdrawal}
          className="grid gap-4 rounded-2xl border border-border bg-card p-5 sm:grid-cols-3"
        >
          <div className="flex flex-col gap-2">
            <label htmlFor="withdraw-amount" className="font-medium">
              {t('amountLabel')}
            </label>
            <input
              id="withdraw-amount"
              name="amount"
              inputMode="decimal"
              dir="ltr"
              required
              autoComplete="off"
              className={`${fieldClass} text-start`}
            />
          </div>
          <div className="flex flex-col gap-2">
            <label htmlFor="withdraw-channel" className="font-medium">
              {t('channelLabel')}
            </label>
            <select id="withdraw-channel" name="channel" required className={fieldClass}>
              {payoutChannel.options.map((channel) => (
                <option key={channel} value={channel}>
                  {vocabulary(`payoutChannels.${channel}`)}
                </option>
              ))}
            </select>
          </div>
          <div className="flex flex-col gap-2">
            <label htmlFor="withdraw-destination" className="font-medium">
              {t('destinationLabel')}
            </label>
            <input
              id="withdraw-destination"
              name="destination"
              dir="ltr"
              required
              minLength={6}
              maxLength={40}
              autoComplete="off"
              className={`${fieldClass} text-start`}
            />
          </div>
          <p className="text-sm text-muted-foreground sm:col-span-3">{t('rules')}</p>
          <Button type="submit" size="lg" className="sm:col-span-3 sm:justify-self-start">
            {t('submit')}
          </Button>
        </form>
      )}
      <h3 className="font-bold">{t('historyTitle')}</h3>
      {page.items.length === 0 ? (
        <p className="text-muted-foreground">{t('historyEmpty')}</p>
      ) : (
        <ul className="flex flex-col divide-y divide-border rounded-2xl border border-border bg-card">
          {page.items.map((payout) => (
            <li key={payout.id} className="flex flex-wrap items-center justify-between gap-2 p-4">
              <div className="flex flex-col">
                <span>
                  {vocabulary(`payoutChannels.${payout.channel}`)}{' '}
                  <span dir="ltr">{payout.destination}</span>
                </span>
                <span className="text-sm text-muted-foreground">
                  {formatDateTime(payout.createdAt)}
                </span>
                {payout.failureReason !== undefined && (
                  <span className="text-sm text-destructive">{payout.failureReason}</span>
                )}
              </div>
              <div className="flex flex-col items-end">
                <span className="font-bold">{formatMoney(payout.amount)}</span>
                <span className="text-sm">{vocabulary(`payoutStates.${payout.state}`)}</span>
              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
