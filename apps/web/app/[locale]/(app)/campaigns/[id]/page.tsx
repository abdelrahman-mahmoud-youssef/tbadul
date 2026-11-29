import { getTranslations } from 'next-intl/server';
import { PageHeader } from '@/components/shell/page-header';
import { CampaignDetail } from '@/features/campaigns/campaign-detail';
import { exchangeSession } from '@/lib/session';

export default async function CampaignPage({ params }: PageProps<'/[locale]/campaigns/[id]'>) {
  await exchangeSession();
  const [{ id }, t] = await Promise.all([params, getTranslations('campaigns')]);
  return (
    <>
      <PageHeader title={t('title')} />
      <CampaignDetail id={id} />
    </>
  );
}
