import { getTranslations } from 'next-intl/server';
import { PageHeader } from '@/components/shell/page-header';
import { WalletOverview } from '@/features/wallet/wallet-overview';
import { exchangeSession } from '@/lib/session';

export default async function WalletPage() {
  await exchangeSession();
  const t = await getTranslations('wallet');
  return (
    <>
      <PageHeader title={t('title')} />
      <WalletOverview />
    </>
  );
}
