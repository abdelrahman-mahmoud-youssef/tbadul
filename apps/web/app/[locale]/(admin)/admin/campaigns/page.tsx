import { getTranslations } from 'next-intl/server';
import { AdminSections } from '@/components/shell/admin-sections';
import { PageHeader } from '@/components/shell/page-header';
import { CampaignModeration } from '@/features/exchange-admin/campaign-moderation';
import { single, type SearchParam } from '@/lib/search-param';
import { exchangeSession } from '@/lib/session';

interface CampaignsPageProps {
  readonly searchParams: Promise<{
    readonly state?: SearchParam;
    readonly done?: SearchParam;
    readonly error?: SearchParam;
  }>;
}

export default async function AdminCampaignsPage({ searchParams }: CampaignsPageProps) {
  await exchangeSession();
  const [t, query] = await Promise.all([getTranslations('adminCampaigns'), searchParams]);
  return (
    <>
      <PageHeader title={t('title')} />
      <AdminSections current="campaigns" />
      <CampaignModeration
        state={single(query.state)}
        done={single(query.done)}
        error={single(query.error)}
      />
    </>
  );
}
