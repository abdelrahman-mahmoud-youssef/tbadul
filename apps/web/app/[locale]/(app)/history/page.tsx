import { getTranslations } from 'next-intl/server';
import { PageHeader } from '@/components/shell/page-header';
import { HistoryList } from '@/features/history/history-list';
import { exchangeSession } from '@/lib/session';

export default async function HistoryPage() {
  await exchangeSession();
  const t = await getTranslations('history');
  return (
    <>
      <PageHeader title={t('title')} />
      <HistoryList />
    </>
  );
}
