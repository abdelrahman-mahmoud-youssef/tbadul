import { getTranslations } from 'next-intl/server';
import { PageHeader } from '@/components/shell/page-header';
import { WalletOverview } from '@/features/wallet/wallet-overview';
import { Withdrawals } from '@/features/wallet/withdrawals';
import { single, type SearchParam } from '@/lib/search-param';
import { exchangeSession } from '@/lib/session';

interface WalletPageProps {
  readonly searchParams: Promise<{ readonly done?: SearchParam; readonly error?: SearchParam }>;
}

export default async function WalletPage({ searchParams }: WalletPageProps) {
  const session = await exchangeSession();
  const [t, query] = await Promise.all([getTranslations('wallet'), searchParams]);
  const { withdrawals } = session.features;
  return (
    <>
      <PageHeader title={t('title')} />
      <WalletOverview withdrawals={withdrawals} />
      {withdrawals && <Withdrawals done={single(query.done)} error={single(query.error)} />}
    </>
  );
}
