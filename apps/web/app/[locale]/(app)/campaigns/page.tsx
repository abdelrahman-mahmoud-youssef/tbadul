import { getTranslations } from 'next-intl/server';
import { PageHeader } from '@/components/shell/page-header';
import { CampaignList } from '@/features/campaigns/campaign-list';
import { exchangeSession } from '@/lib/session';

export default async function CampaignsPage() {
  await exchangeSession();
  const t = await getTranslations('campaigns');
  return (
    <>
      <PageHeader title={t('title')} />
      <CampaignList />
    </>
  );
}
