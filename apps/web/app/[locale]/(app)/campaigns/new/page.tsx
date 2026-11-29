import { getTranslations } from 'next-intl/server';
import { PageHeader } from '@/components/shell/page-header';
import { CampaignForm } from '@/features/campaigns/campaign-form';
import { exchangeSession } from '@/lib/session';

interface NewCampaignPageProps {
  readonly searchParams: Promise<{
    readonly targets?: string | string[];
    readonly error?: string | string[];
  }>;
}

const single = (value: string | string[] | undefined): string | undefined =>
  Array.isArray(value) ? value[0] : value;

export default async function NewCampaignPage({ searchParams }: NewCampaignPageProps) {
  await exchangeSession();
  const [t, query] = await Promise.all([getTranslations('campaigns'), searchParams]);
  return (
    <>
      <PageHeader title={t('newTitle')} />
      <CampaignForm
        targets={Number.parseInt(single(query.targets) ?? '1', 10) || 1}
        error={single(query.error)}
      />
    </>
  );
}
