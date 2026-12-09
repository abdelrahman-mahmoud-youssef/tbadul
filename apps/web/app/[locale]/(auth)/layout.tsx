import { CheckCircle2 } from 'lucide-react';
import { getTranslations } from 'next-intl/server';
import { BrandMark } from '@/components/brand/brand-mark';
import { Wordmark } from '@/components/brand/wordmark';
import { ThemeSwitch } from '@/components/theme/theme-switch';

const points = ['clearReward', 'autoCheck', 'ledger'] as const;

export default async function AuthLayout({ children }: LayoutProps<'/[locale]'>) {
  const [t, home] = await Promise.all([getTranslations('authPanel'), getTranslations('home')]);
  return (
    <div className="grid min-h-dvh pt-[env(safe-area-inset-top)] pb-[env(safe-area-inset-bottom)] lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
      <div className="flex flex-col">
        <header className="mx-auto flex w-full max-w-md items-center justify-between gap-4 px-4 py-3">
          <Wordmark />
          <ThemeSwitch />
        </header>
        <main className="mx-auto flex w-full max-w-md flex-1 flex-col justify-center px-4 pt-6 pb-16">
          <div className="flex flex-col gap-6 rounded-2xl border border-border bg-card p-6 shadow-sm">
            {children}
          </div>
        </main>
      </div>
      <aside
        aria-label={t('label')}
        className="hidden flex-col justify-center gap-8 bg-primary p-12 text-primary-foreground lg:flex"
      >
        <BrandMark className="size-20" aria-hidden="true" />
        <div className="flex max-w-md flex-col gap-3">
          <p className="text-3xl leading-snug font-bold">{t('title')}</p>
          <p className="text-lg opacity-90">{home('promise')}</p>
        </div>
        <ul className="flex flex-col gap-3">
          {points.map((point) => (
            <li key={point} className="flex items-center gap-3 text-lg">
              <CheckCircle2 aria-hidden="true" className="size-6 shrink-0" />
              {home(`trust.${point}`)}
            </li>
          ))}
        </ul>
      </aside>
    </div>
  );
}
