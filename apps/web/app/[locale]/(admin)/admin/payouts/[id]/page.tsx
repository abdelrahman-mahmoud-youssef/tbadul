import { payoutIdParam } from '@engagement-exchange/contracts';
import { getTranslations } from 'next-intl/server';
import { notFound } from 'next/navigation';
import { AdminSections } from '@/components/shell/admin-sections';
import { PageHeader } from '@/components/shell/page-header';
import { PayoutDetail } from '@/features/exchange-admin/payout-admin';
import { single, type SearchParam } from '@/lib/search-param';
import { withdrawalSession } from '@/lib/session';

interface PayoutPageProps {
  readonly params: Promise<{ readonly id: string }>;
  readonly searchParams: Promise<{ readonly done?: SearchParam; readonly error?: SearchParam }>;
}

export default async function AdminPayoutPage({ params, searchParams }: PayoutPageProps) {
  await withdrawalSession();
  const [t, { id }, query] = await Promise.all([
    getTranslations('adminPayouts'),
    params,
    searchParams,
  ]);
  if (!payoutIdParam.safeParse(id).success) notFound();
  return (
    <>
      <PageHeader title={t('detailTitle')} />
      <AdminSections current="payouts" />
      <PayoutDetail id={id} done={single(query.done)} error={single(query.error)} />
    </>
  );
}
