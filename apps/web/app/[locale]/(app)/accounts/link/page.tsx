import { getLocale, getTranslations } from 'next-intl/server';
import { PageHeader } from '@/components/shell/page-header';
import { LinkSteps } from '@/features/accounts/link-steps';
import { LinkStartForm } from '@/features/accounts/link-start-form';
import { PlatformPicker } from '@/features/accounts/platform-picker';
import { TelegramLink } from '@/features/accounts/telegram-link';
import { localizedPath } from '@/i18n/paths';
import { livePlatformsFor, platformFrom } from '@/lib/platforms';
import { single, type SearchParam } from '@/lib/search-param';
import { currentSession } from '@/lib/session';

interface LinkAccountPageProps {
  readonly searchParams: Promise<{ readonly platform?: SearchParam; readonly error?: SearchParam }>;
}

export default async function LinkAccountPage({ searchParams }: LinkAccountPageProps) {
  const [t, platforms, locale, query, session] = await Promise.all([
    getTranslations('link'),
    getTranslations('platforms'),
    getLocale(),
    searchParams,
    currentSession(),
  ]);
  const live = livePlatformsFor(session?.features);
  const platform = platformFrom(query.platform, live);
  return (
    <>
      <div className="flex flex-col gap-2">
        <PageHeader title={t('title')} />
        {platform !== 'telegram' && <p className="text-muted-foreground">{t('lead')}</p>}
      </div>
      <PlatformPicker selected={platform} title={platforms('choose')} live={live} />
      {platform === 'telegram' ? (
        <TelegramLink error={single(query.error)} />
      ) : (
        <>
          <LinkSteps current="account" />
          <section className="rounded-2xl border border-border bg-card p-5">
            <LinkStartForm
              platform={platform}
              claimPath={localizedPath('/accounts/link', locale)}
              copy={{
                label: t('accountLabel'),
                hint: platforms(`${platform}.accountHint`),
                submit: t('start'),
                pending: t('checking'),
                slow: t('slow'),
              }}
            />
          </section>
        </>
      )}
    </>
  );
}
