import { ArrowLeftRight, Plus } from 'lucide-react';
import { getTranslations } from 'next-intl/server';
import { buttonVariants } from '@/components/ui/button';
import { LocaleLink } from '@/i18n/locale-link';

export async function ShortBalanceLinks({ transfer }: { readonly transfer: boolean }) {
  const t = await getTranslations('wallet.short');
  return (
    <div className="flex flex-wrap gap-2">
      <LocaleLink href="/wallet#top-up" className={buttonVariants({ variant: 'outline' })}>
        <Plus aria-hidden="true" />
        {t('topUp')}
      </LocaleLink>
      {transfer && (
        <LocaleLink
          href="/wallet#transfer-title"
          className={buttonVariants({ variant: 'outline' })}
        >
          <ArrowLeftRight aria-hidden="true" />
          {t('transfer')}
        </LocaleLink>
      )}
    </div>
  );
}
