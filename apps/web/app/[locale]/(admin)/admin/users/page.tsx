import { getTranslations } from 'next-intl/server';
import { AdminSections } from '@/components/shell/admin-sections';
import { PageHeader } from '@/components/shell/page-header';
import { UserLookup } from '@/features/exchange-admin/user-admin';
import { single, type SearchParam } from '@/lib/search-param';
import { exchangeSession } from '@/lib/session';

interface UsersPageProps {
  readonly searchParams: Promise<{ readonly email?: SearchParam; readonly error?: SearchParam }>;
}

export default async function AdminUsersPage({ searchParams }: UsersPageProps) {
  await exchangeSession();
  const [t, query] = await Promise.all([getTranslations('adminUsers'), searchParams]);
  const email = single(query.email);
  const error = single(query.error);
  return (
    <>
      <PageHeader title={t('title')} />
      <AdminSections current="users" />
      <UserLookup {...(email !== undefined && { email })} {...(error !== undefined && { error })} />
    </>
  );
}
