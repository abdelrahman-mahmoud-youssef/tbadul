import { walletResponse } from '@engagement-exchange/contracts';
import { ArrowUpLeft, Plus } from 'lucide-react';
import { getTranslations } from 'next-intl/server';
import { buttonVariants } from '@/components/ui/button';
import { LocaleLink } from '@/i18n/locale-link';
import { formatMoney } from '@/lib/money';
import { serverRequest } from '@/lib/server-api';

export async function WalletCard() {
  const [t, { wallet }] = await Promise.all([
    getTranslations('shell.wallet'),
    serverRequest(walletResponse, '/wallet'),
  ]);
  return (
    <section
      aria-label={t('title')}
      className="flex flex-col gap-3 rounded-2xl border border-border bg-background p-4"
    >
      <dl className="flex flex-col gap-1">
        <div className="flex items-baseline justify-between gap-2">
          <dt className="text-sm text-muted-foreground">{t('available')}</dt>
          <dd dir="ltr" className="text-xl font-bold text-primary">
            {formatMoney(wallet.available)}
          </dd>
        </div>
        <div className="flex items-baseline justify-between gap-2 text-sm">
          <dt className="text-muted-foreground">{t('pending')}</dt>
          <dd dir="ltr" className="font-medium">
            {formatMoney(wallet.pending)}
          </dd>
        </div>
        <div className="flex items-baseline justify-between gap-2 text-sm">
          <dt className="text-muted-foreground">{t('committed')}</dt>
          <dd dir="ltr" className="font-medium">
            {formatMoney(wallet.committed)}
          </dd>
        </div>
      </dl>
      <div className="grid grid-cols-2 gap-2">
        <LocaleLink href="/wallet" className={`${buttonVariants()} px-2 text-sm`}>
          <Plus aria-hidden="true" />
          {t('topUp')}
        </LocaleLink>
        <LocaleLink
          href="/wallet"
          className={`${buttonVariants({ variant: 'outline' })} px-2 text-sm`}
        >
          <ArrowUpLeft aria-hidden="true" className="ltr:-scale-x-100" />
          {t('withdraw')}
        </LocaleLink>
      </div>
    </section>
  );
}
