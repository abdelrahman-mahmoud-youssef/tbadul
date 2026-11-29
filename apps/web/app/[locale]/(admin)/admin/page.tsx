import { getTranslations } from 'next-intl/server';
import { AdminSections } from '@/components/shell/admin-sections';
import { PageHeader } from '@/components/shell/page-header';
import { AdminOverview } from '@/features/admin/admin-overview';
import { single, type SearchParam } from '@/lib/search-param';

interface AdminPageProps {
  readonly searchParams: Promise<{ readonly added?: SearchParam; readonly error?: SearchParam }>;
}

export default async function AdminPage({ searchParams }: AdminPageProps) {
  const [t, query] = await Promise.all([getTranslations('admin'), searchParams]);
  return (
    <>
      <PageHeader title={t('title')} />
      <AdminSections current="overview" />
      <AdminOverview added={single(query.added)} error={single(query.error)} />
    </>
  );
}
