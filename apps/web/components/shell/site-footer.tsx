import { BadgeCheck } from 'lucide-react';
import { getTranslations } from 'next-intl/server';
import { BrandMark } from '@/components/brand/brand-mark';

export async function SiteFooter({ year }: { readonly year: number }) {
  const [t, brand] = await Promise.all([getTranslations('shell.footer'), getTranslations('brand')]);
  return (
    <footer className="mx-auto w-full max-w-5xl px-4 pb-28 md:px-8 lg:pb-8">
      <div className="@container flex flex-col gap-4 rounded-2xl border border-border bg-card p-5 @lg:flex-row @lg:items-center @lg:justify-between">
        <div className="flex flex-col gap-1">
          <span className="flex items-center gap-2 font-bold text-primary">
            <BrandMark className="size-7" />
            <span className="text-foreground">{brand('name')}</span>
          </span>
          <p className="text-sm text-muted-foreground">{t('rights', { year: String(year) })}</p>
        </div>
        <ul className="flex flex-wrap items-center gap-x-5 gap-y-2">
          <li>
            <span className="inline-flex items-center gap-2 rounded-full border border-primary/40 px-3 py-1 text-sm font-medium text-primary">
              <BadgeCheck aria-hidden="true" className="size-4" />
              {t('trust')}
            </span>
          </li>
        </ul>
      </div>
    </footer>
  );
}
