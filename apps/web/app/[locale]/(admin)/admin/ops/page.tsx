import { getTranslations } from 'next-intl/server';
import { AdminSections } from '@/components/shell/admin-sections';
import { PageHeader } from '@/components/shell/page-header';
import { OpsOverview } from '@/features/exchange-admin/ops-overview';
import { exchangeSession } from '@/lib/session';

export default async function AdminOpsPage() {
  await exchangeSession();
  const t = await getTranslations('adminOps');
  return (
    <>
      <PageHeader title={t('title')} />
      <AdminSections current="ops" />
      <OpsOverview />
    </>
  );
}
