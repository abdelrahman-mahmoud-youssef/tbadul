import { SlidersHorizontal } from 'lucide-react';
import { getTranslations } from 'next-intl/server';
import { AdminSections } from '@/components/shell/admin-sections';
import { PageHeader } from '@/components/shell/page-header';
import { EmptyState } from '@/components/states/empty-state';
import { buttonVariants } from '@/components/ui/button';
import { LocaleLink } from '@/i18n/locale-link';
import { AnnouncementSettings } from '@/features/exchange-admin/announcement-settings';
import { single, type SearchParam } from '@/lib/search-param';
import { currentSession } from '@/lib/session';

interface SettingsPageProps {
  readonly searchParams: Promise<{ readonly done?: SearchParam; readonly error?: SearchParam }>;
}

export default async function AdminSettingsPage({ searchParams }: SettingsPageProps) {
  const [t, query, session] = await Promise.all([
    getTranslations('adminSettings'),
    searchParams,
    currentSession(),
  ]);
  const banner = session?.features.announcementBanner === true;
  return (
    <>
      <PageHeader title={t('title')} />
      <AdminSections current="settings" />
      {banner ? (
        <AnnouncementSettings done={single(query.done)} error={single(query.error)} />
      ) : (
        <EmptyState
          icon={<SlidersHorizontal aria-hidden="true" />}
          title={t('emptyTitle')}
          body={t('emptyBody')}
          action={
            <LocaleLink href="/admin" className={buttonVariants({ size: 'lg' })}>
              {t('emptyAction')}
            </LocaleLink>
          }
        />
      )}
    </>
  );
}
