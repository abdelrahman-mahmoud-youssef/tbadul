import { statementPage, walletResponse } from '@engagement-exchange/contracts';
import { getTranslations } from 'next-intl/server';
import { formatDateTime } from '@/lib/format';
import { formatMinor, formatMoney } from '@/lib/money';
import { serverRequest } from '@/lib/server-api';

const entryKinds = [
  'adjust',
  'fund',
  'release',
  'cancel_refund',
  'sweep',
  'payout_request',
  'payout_fail',
] as const;

type EntryKind = (typeof entryKinds)[number];

const isEntryKind = (kind: string): kind is EntryKind => entryKinds.some((known) => known === kind);

export async function WalletOverview({ withdrawals }: { readonly withdrawals: boolean }) {
  const [t, vocabulary, { wallet }, statement] = await Promise.all([
    getTranslations('wallet'),
    getTranslations('exchange'),
    serverRequest(walletResponse, '/wallet'),
    serverRequest(statementPage, '/wallet/entries?limit=50'),
  ]);
  const balances = [
    { key: 'available', label: t('available'), money: wallet.available },
    { key: 'pending', label: t('pending'), money: wallet.pending },
    { key: 'committed', label: t('committed'), money: wallet.committed },
  ] as const;

  return (
    <div className="flex flex-col gap-6">
      {wallet.frozen && (
        <p role="alert" className="rounded-2xl border border-destructive p-4 text-destructive">
          {t('frozen')}
        </p>
      )}
      <dl className="grid gap-3 sm:grid-cols-3">
        {balances.map((balance) => (
          <div
            key={balance.key}
            className="flex flex-col gap-1 rounded-2xl border border-border bg-card p-5"
          >
            <dt className="text-muted-foreground">{balance.label}</dt>
            <dd className="text-2xl font-bold">{formatMoney(balance.money)}</dd>
          </div>
        ))}
      </dl>

      <section aria-labelledby="statement-title" className="flex flex-col gap-3">
        <h2 id="statement-title" className="text-lg font-bold">
          {t('statementTitle')}
        </h2>
        {statement.items.length === 0 ? (
          <p className="text-muted-foreground">{t('statementEmpty')}</p>
        ) : (
          <ul className="flex flex-col divide-y divide-border rounded-2xl border border-border bg-card">
            {statement.items.map((line) => (
              <li key={line.id} className="flex flex-wrap items-center justify-between gap-2 p-4">
                <div className="flex flex-col">
                  <span>
                    {isEntryKind(line.kind) ? vocabulary(`entryKinds.${line.kind}`) : line.kind}
                  </span>
                  <span className="text-sm text-muted-foreground">
                    {formatDateTime(line.postedAt)}
                  </span>
                </div>
                <span dir="ltr" className="font-bold">
                  {formatMinor(BigInt(line.amountMinor))}
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>

      <div className="grid gap-3 sm:grid-cols-2">
        <section className="flex flex-col gap-2 rounded-2xl border border-border bg-card p-5">
          <h2 className="font-bold">{t('topUpTitle')}</h2>
          <p className="text-muted-foreground">{t('topUpBody')}</p>
        </section>
        {!withdrawals && (
          <section className="flex flex-col gap-2 rounded-2xl border border-border bg-card p-5">
            <h2 className="font-bold">{t('payoutTitle')}</h2>
            <p className="text-muted-foreground">{t('payoutBody')}</p>
          </section>
        )}
      </div>
    </div>
  );
}
