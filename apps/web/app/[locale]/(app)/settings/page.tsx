import { getTranslations } from 'next-intl/server';
import { notFound } from 'next/navigation';
import { PageHeader } from '@/components/shell/page-header';
import { SettingsPanels } from '@/features/settings/settings-panels';
import { single, type SearchParam } from '@/lib/search-param';
import { currentSession } from '@/lib/session';

interface SettingsPageProps {
  readonly searchParams: Promise<{ readonly done?: SearchParam; readonly error?: SearchParam }>;
}

export default async function SettingsPage({ searchParams }: SettingsPageProps) {
  const session = await currentSession();
  if (session?.features.settings !== true) notFound();
  const [t, query] = await Promise.all([getTranslations('settings'), searchParams]);
  return (
    <>
      <PageHeader title={t('title')} />
      <SettingsPanels
        name={session.user.name}
        done={single(query.done)}
        error={single(query.error)}
      />
    </>
  );
}
