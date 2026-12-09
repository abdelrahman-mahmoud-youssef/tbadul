import type { Wallet } from '@engagement-exchange/contracts';
import { ArrowUpLeft, Plus } from 'lucide-react';
import { getTranslations } from 'next-intl/server';
import { LocaleLink } from '@/i18n/locale-link';
import { formatMoney } from '@/lib/money';

const actionClass =
  'inline-flex items-center gap-1 rounded-full px-2 py-1 text-sm font-medium text-primary hover:bg-secondary focus-visible:outline-2 focus-visible:outline-ring';

export async function WalletCard({ wallet }: { readonly wallet: Wallet }) {
  const t = await getTranslations('shell.wallet');
  return (
    <section
      aria-label={t('title')}
      className="flex flex-col gap-3 rounded-2xl border border-border bg-background p-4"
    >
      <div className="flex flex-col gap-1">
        <div className="flex items-baseline justify-between gap-2">
          <h3 className="text-sm text-muted-foreground">{t('campaign')}</h3>
          <LocaleLink href="/wallet#top-up" className={actionClass}>
            <Plus aria-hidden="true" className="size-4" />
            {t('topUp')}
          </LocaleLink>
        </div>
        <p className="text-xl font-bold text-primary">{formatMoney(wallet.campaign)}</p>
      </div>
      <div className="flex flex-col gap-1 border-t border-border pt-3">
        <div className="flex items-baseline justify-between gap-2">
          <h3 className="text-sm text-muted-foreground">{t('earnings')}</h3>
          <LocaleLink href="/wallet#earnings-wallet" className={actionClass}>
            <ArrowUpLeft aria-hidden="true" className="size-4 ltr:-scale-x-100" />
            {t('withdraw')}
          </LocaleLink>
        </div>
        <p className="text-xl font-bold">{formatMoney(wallet.earnings)}</p>
        <p className="text-sm text-muted-foreground">
          {t('pending', { amount: formatMoney(wallet.pending) })}
        </p>
      </div>
    </section>
  );
}
