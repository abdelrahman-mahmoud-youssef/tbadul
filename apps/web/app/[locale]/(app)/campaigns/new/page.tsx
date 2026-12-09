import { getTranslations } from 'next-intl/server';
import { PageHeader } from '@/components/shell/page-header';
import { PlatformTabs } from '@/components/platform/platform-tabs';
import { CampaignForm } from '@/features/campaigns/campaign-form';
import { livePlatformsFor, platformFrom } from '@/lib/platforms';
import { single, type SearchParam } from '@/lib/search-param';
import { exchangeSession } from '@/lib/session';

interface NewCampaignPageProps {
  readonly searchParams: Promise<{
    readonly targets?: SearchParam;
    readonly error?: SearchParam;
    readonly platform?: SearchParam;
  }>;
}

export default async function NewCampaignPage({ searchParams }: NewCampaignPageProps) {
  const session = await exchangeSession();
  const [t, query] = await Promise.all([getTranslations('campaigns'), searchParams]);
  const live = livePlatformsFor(session.features);
  const platform = platformFrom(query.platform, live);
  return (
    <>
      <PageHeader title={t('newTitle')} />
      {live.length > 1 && <PlatformTabs live={live} selected={platform} path="/campaigns/new" />}
      <CampaignForm
        platform={platform}
        targets={Number.parseInt(single(query.targets) ?? '1', 10) || 1}
        error={single(query.error)}
        campaignMinor={session.wallet?.campaign.amountMinor ?? '0'}
        transfer={session.features.walletTransfer}
      />
    </>
  );
}
