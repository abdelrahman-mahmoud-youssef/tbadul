import { adminUserParam } from '@engagement-exchange/contracts';
import { getTranslations } from 'next-intl/server';
import { notFound } from 'next/navigation';
import { AdminSections } from '@/components/shell/admin-sections';
import { PageHeader } from '@/components/shell/page-header';
import { UserDetail } from '@/features/exchange-admin/user-admin';
import { single, type SearchParam } from '@/lib/search-param';
import { exchangeSession } from '@/lib/session';

interface UserPageProps {
  readonly params: Promise<{ readonly id: string }>;
  readonly searchParams: Promise<{ readonly done?: SearchParam; readonly error?: SearchParam }>;
}

export default async function AdminUserPage({ params, searchParams }: UserPageProps) {
  await exchangeSession();
  const [t, { id }, query] = await Promise.all([
    getTranslations('adminUsers'),
    params,
    searchParams,
  ]);
  if (!adminUserParam.safeParse(id).success) notFound();
  return (
    <>
      <PageHeader title={t('detailTitle')} />
      <AdminSections current="users" />
      <UserDetail id={id} done={single(query.done)} error={single(query.error)} />
    </>
  );
}
