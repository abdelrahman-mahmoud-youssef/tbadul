import { linkedAccountsResponse, type Platform } from '@engagement-exchange/contracts';
import { getTranslations } from 'next-intl/server';
import { UpcomingPlatforms } from '@/components/platform/upcoming-platforms';
import { serverRequest } from '@/lib/server-api';
import { PlatformAccountsSection } from './platform-accounts';

interface AccountsOverviewProps {
  readonly platform: Platform;
  readonly hide: boolean;
}

export async function AccountsOverview({ platform, hide }: AccountsOverviewProps) {
  const [platformsCopy, { platforms }] = await Promise.all([
    getTranslations('platforms'),
    serverRequest(linkedAccountsResponse, '/linked-accounts'),
  ]);
  const entry = platforms.find((candidate) => candidate.platform === platform) ?? platforms[0];

  return (
    <div className="flex flex-col gap-8">
      {entry !== undefined && <PlatformAccountsSection entry={entry} hide={hide} />}
      <UpcomingPlatforms title={platformsCopy('comingTitle')} body={platformsCopy('comingBody')} />
    </div>
  );
}
