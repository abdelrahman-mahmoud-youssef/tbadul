import { getTranslations } from 'next-intl/server';
import { AdminSections } from '@/components/shell/admin-sections';
import { PageHeader } from '@/components/shell/page-header';
import { PayoutQueue } from '@/features/exchange-admin/payout-admin';
import { single, type SearchParam } from '@/lib/search-param';
import { withdrawalSession } from '@/lib/session';

interface PayoutsPageProps {
  readonly searchParams: Promise<{ readonly all?: SearchParam }>;
}

export default async function AdminPayoutsPage({ searchParams }: PayoutsPageProps) {
  await withdrawalSession();
  const [t, query] = await Promise.all([getTranslations('adminPayouts'), searchParams]);
  return (
    <>
      <PageHeader title={t('title')} />
      <AdminSections current="payouts" />
      <PayoutQueue all={single(query.all) === '1'} />
    </>
  );
}
