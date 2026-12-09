import type { Wallet } from '@engagement-exchange/contracts';
import { ArrowUpLeft, Megaphone, Wallet as WalletIcon } from 'lucide-react';
import { getTranslations } from 'next-intl/server';
import { buttonVariants } from '@/components/ui/button';
import { formatMoney } from '@/lib/money';
import { WalletStatement } from './wallet-statement';

interface WalletOverviewProps {
  readonly wallet: Wallet;
  readonly withdrawals: boolean;
}

export async function WalletOverview({ wallet, withdrawals }: WalletOverviewProps) {
  const t = await getTranslations('wallet');

  return (
    <div className="flex flex-col gap-6">
      {wallet.frozen && (
        <p role="alert" className="rounded-2xl border border-destructive p-4 text-destructive">
          {t('frozen')}
        </p>
      )}
      <div className="grid gap-4 md:grid-cols-2">
        <section
          aria-labelledby="campaign-wallet"
          className="flex flex-col gap-4 rounded-2xl border border-border bg-card p-5"
        >
          <div className="flex flex-col gap-1">
            <h2 id="campaign-wallet" className="flex items-center gap-2 text-lg font-bold">
              <Megaphone aria-hidden="true" className="size-5 text-primary" />
              {t('campaignTitle')}
            </h2>
            <p className="text-muted-foreground">{t('campaignLead')}</p>
          </div>
          <dl className="grid grid-cols-2 gap-3">
            <div className="flex flex-col gap-1">
              <dt className="text-muted-foreground">{t('campaignAvailable')}</dt>
              <dd className="text-2xl font-bold text-primary">{formatMoney(wallet.campaign)}</dd>
            </div>
            <div className="flex flex-col gap-1">
              <dt className="text-muted-foreground">{t('committed')}</dt>
              <dd className="text-2xl font-bold">{formatMoney(wallet.committed)}</dd>
            </div>
          </dl>
          <div id="top-up" className="flex flex-col gap-1 rounded-xl bg-secondary p-4">
            <h3 className="font-bold text-secondary-foreground">{t('topUpTitle')}</h3>
            <p className="text-secondary-foreground">{t('topUpBody')}</p>
          </div>
          <WalletStatement wallet="campaign" />
        </section>

        <section
          aria-labelledby="earnings-wallet"
          className="flex flex-col gap-4 rounded-2xl border border-border bg-card p-5"
        >
          <div className="flex flex-col gap-1">
            <h2 id="earnings-wallet" className="flex items-center gap-2 text-lg font-bold">
              <WalletIcon aria-hidden="true" className="size-5 text-primary" />
              {t('earningsTitle')}
            </h2>
            <p className="text-muted-foreground">{t('earningsLead')}</p>
          </div>
          <dl className="grid grid-cols-2 gap-3">
            <div className="flex flex-col gap-1">
              <dt className="text-muted-foreground">{t('earningsAvailable')}</dt>
              <dd className="text-2xl font-bold text-primary">{formatMoney(wallet.earnings)}</dd>
            </div>
            <div className="flex flex-col gap-1">
              <dt className="text-muted-foreground">{t('pending')}</dt>
              <dd className="text-2xl font-bold">{formatMoney(wallet.pending)}</dd>
            </div>
          </dl>
          {withdrawals ? (
            <a href="#withdraw-title" className={buttonVariants({ variant: 'outline' })}>
              <ArrowUpLeft aria-hidden="true" className="ltr:-scale-x-100" />
              {t('withdraw')}
            </a>
          ) : (
            <div className="flex flex-col gap-1 rounded-xl bg-secondary p-4">
              <h3 className="font-bold text-secondary-foreground">{t('payoutTitle')}</h3>
              <p className="text-secondary-foreground">{t('payoutBody')}</p>
            </div>
          )}
          <WalletStatement wallet="earnings" />
        </section>
      </div>
    </div>
  );
}
