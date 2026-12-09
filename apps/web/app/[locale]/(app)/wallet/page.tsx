import { walletResponse } from '@engagement-exchange/contracts';
import { getTranslations } from 'next-intl/server';
import { PageHeader } from '@/components/shell/page-header';
import { WalletOverview } from '@/features/wallet/wallet-overview';
import { WalletTransfer } from '@/features/wallet/wallet-transfer';
import { Withdrawals } from '@/features/wallet/withdrawals';
import { single, type SearchParam } from '@/lib/search-param';
import { serverRequest } from '@/lib/server-api';
import { exchangeSession } from '@/lib/session';

interface WalletPageProps {
  readonly searchParams: Promise<{
    readonly done?: SearchParam;
    readonly error?: SearchParam;
    readonly transfer?: SearchParam;
    readonly transferError?: SearchParam;
  }>;
}

export default async function WalletPage({ searchParams }: WalletPageProps) {
  const session = await exchangeSession();
  const [t, query] = await Promise.all([getTranslations('wallet'), searchParams]);
  const { withdrawals, walletTransfer } = session.features;
  const wallet = session.wallet ?? (await serverRequest(walletResponse, '/wallet')).wallet;
  return (
    <>
      <PageHeader title={t('title')} />
      <WalletOverview wallet={wallet} withdrawals={withdrawals} />
      {walletTransfer && (
        <WalletTransfer
          done={single(query.transfer) === 'done'}
          error={single(query.transferError)}
        />
      )}
      {withdrawals && <Withdrawals done={single(query.done)} error={single(query.error)} />}
    </>
  );
}
