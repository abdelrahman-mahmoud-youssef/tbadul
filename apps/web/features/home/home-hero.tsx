import {
  BadgeCheck,
  Link2,
  ListChecks,
  Megaphone,
  ReceiptText,
  ShieldCheck,
  Zap,
} from 'lucide-react';
import { getTranslations } from 'next-intl/server';
import { BrandMark } from '@/components/brand/brand-mark';
import { PlatformIcon } from '@/components/platform/platform-icon';
import { buttonVariants } from '@/components/ui/button';
import { LocaleLink } from '@/i18n/locale-link';

interface HomeHeroProps {
  readonly exchange: boolean;
  readonly greeting: string;
}

const orbit = [
  { id: 'tiktok', place: 'top-[6%] start-[14%]' },
  { id: 'instagram', place: 'top-[18%] end-[4%]' },
  { id: 'youtube', place: 'bottom-[10%] end-[16%]' },
  { id: 'telegram', place: 'bottom-[20%] start-[2%]' },
] as const;

export async function HomeHero({ exchange, greeting }: HomeHeroProps) {
  const t = await getTranslations('home');
  const trust = [
    { key: 'clearReward', icon: <BadgeCheck aria-hidden="true" /> },
    { key: 'autoCheck', icon: <ShieldCheck aria-hidden="true" /> },
    { key: 'ledger', icon: <ReceiptText aria-hidden="true" /> },
  ] as const;
  return (
    <section
      aria-labelledby="home-title"
      className="@container relative overflow-hidden rounded-3xl border border-border bg-card"
    >
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_85%_10%,var(--secondary),transparent_55%),radial-gradient(circle_at_10%_90%,color-mix(in_oklab,var(--primary)_10%,transparent),transparent_50%)]"
      />
      <div className="relative grid items-center gap-8 p-6 md:p-10 @3xl:grid-cols-[1.2fr_0.8fr]">
        <div className="flex flex-col items-start gap-5">
          <p className="flex items-center gap-2 text-sm font-bold text-primary">
            <Zap aria-hidden="true" className="size-4" />
            {greeting}
          </p>
          <h1
            id="home-title"
            className="text-3xl leading-snug font-bold text-balance md:text-4xl md:leading-snug"
          >
            {t('title')}
          </h1>
          <p className="rounded-full border border-primary/30 bg-secondary px-4 py-1.5 text-sm font-medium text-secondary-foreground">
            {t('promise')}
          </p>
          <p className="max-w-prose text-lg leading-relaxed text-muted-foreground">{t('lead')}</p>
          <div className="flex flex-wrap gap-3">
            {exchange ? (
              <>
                <LocaleLink href="/tasks" className={buttonVariants({ size: 'lg' })}>
                  <ListChecks aria-hidden="true" />
                  {t('earn')}
                </LocaleLink>
                <LocaleLink
                  href="/campaigns/new"
                  className={buttonVariants({ size: 'lg', variant: 'outline' })}
                >
                  <Megaphone aria-hidden="true" />
                  {t('advertise')}
                </LocaleLink>
              </>
            ) : (
              <LocaleLink href="/accounts/link" className={buttonVariants({ size: 'lg' })}>
                <Link2 aria-hidden="true" />
                {t('link')}
              </LocaleLink>
            )}
          </div>
          <ul className="flex flex-wrap gap-x-6 gap-y-2 pt-1">
            {trust.map((point) => (
              <li
                key={point.key}
                className="flex items-center gap-2 text-sm font-medium [&_svg]:size-5 [&_svg]:text-primary"
              >
                {point.icon}
                {t(`trust.${point.key}`)}
              </li>
            ))}
          </ul>
        </div>
        <div
          aria-hidden="true"
          className="relative mx-auto hidden aspect-square w-full max-w-xs @3xl:block"
        >
          <div className="absolute inset-[8%] rounded-full border border-dashed border-primary/30" />
          <div className="absolute inset-[24%] rounded-full border border-primary/20" />
          <div className="absolute inset-[30%] grid place-items-center rounded-[2rem] bg-card shadow-xl ring-1 ring-border">
            <BrandMark className="size-24" />
          </div>
          {orbit.map((entry) => (
            <span
              key={entry.id}
              className={`absolute ${entry.place} rounded-xl bg-card shadow-md ring-1 ring-border`}
            >
              <PlatformIcon id={entry.id} />
            </span>
          ))}
        </div>
      </div>
    </section>
  );
}
