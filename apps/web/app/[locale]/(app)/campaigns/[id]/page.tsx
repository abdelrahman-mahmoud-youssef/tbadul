import { campaignIdParam } from '@engagement-exchange/contracts';
import { getTranslations } from 'next-intl/server';
import { PageHeader } from '@/components/shell/page-header';
import { CampaignAnalytics } from '@/features/campaigns/campaign-analytics';
import { CampaignDetail } from '@/features/campaigns/campaign-detail';
import { exchangeSession } from '@/lib/session';

export default async function CampaignPage({ params }: PageProps<'/[locale]/campaigns/[id]'>) {
  const session = await exchangeSession();
  const [{ id }, t] = await Promise.all([params, getTranslations('campaigns')]);
  return (
    <>
      <PageHeader title={t('title')} />
      <CampaignDetail id={id} transfer={session.features.walletTransfer} />
      {session.features.campaignAnalytics && campaignIdParam.safeParse(id).success && (
        <CampaignAnalytics id={id} />
      )}
    </>
  );
}
