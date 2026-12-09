import { errorCode } from '@engagement-exchange/contracts';
import { getTranslations } from 'next-intl/server';
import { PlatformTabs } from '@/components/platform/platform-tabs';
import { PageHeader } from '@/components/shell/page-header';
import { AccountsOverview } from '@/features/accounts/accounts-overview';
import { livePlatformsFor, platformFrom } from '@/lib/platforms';
import { single, type SearchParam } from '@/lib/search-param';
import { currentSession } from '@/lib/session';

interface AccountsPageProps {
  readonly searchParams: Promise<{
    readonly platform?: SearchParam;
    readonly done?: SearchParam;
    readonly error?: SearchParam;
  }>;
}

export default async function AccountsPage({ searchParams }: AccountsPageProps) {
  const [t, errors, query, session] = await Promise.all([
    getTranslations('accounts'),
    getTranslations('errors'),
    searchParams,
    currentSession(),
  ]);
  const live = livePlatformsFor(session?.features);
  const platform = platformFrom(query.platform, live);
  const done = single(query.done);
  const failure = errorCode.safeParse(single(query.error));
  const notice = done === 'hidden' ? t('done.hidden') : done === 'shown' ? t('done.shown') : '';
  return (
    <>
      <PageHeader title={t('title')} />
      {live.length > 1 && <PlatformTabs live={live} selected={platform} path="/accounts" />}
      <p
        role="status"
        className={`empty:hidden ${failure.success ? 'text-destructive' : 'text-primary'}`}
      >
        {failure.success ? errors(failure.data) : notice}
      </p>
      <AccountsOverview platform={platform} hide={session?.features.accountHide ?? false} />
    </>
  );
}
