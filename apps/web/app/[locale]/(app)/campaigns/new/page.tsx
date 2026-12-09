import { pricingResponse, targetKind } from '@engagement-exchange/contracts';
import { getTranslations } from 'next-intl/server';
import { PageHeader } from '@/components/shell/page-header';
import { CampaignForm } from '@/features/campaigns/campaign-form';
import { ServicePicker } from '@/features/campaigns/service-picker';
import { TierPicker, tierRewardOf, tierSteps } from '@/features/campaigns/tier-picker';
import { campaignKindsOf, livePlatformsFor, platformFrom } from '@/lib/platforms';
import { single, type SearchParam } from '@/lib/search-param';
import { serverRequest } from '@/lib/server-api';
import { exchangeSession } from '@/lib/session';

interface NewCampaignPageProps {
  readonly searchParams: Promise<{
    readonly targets?: SearchParam;
    readonly error?: SearchParam;
    readonly platform?: SearchParam;
    readonly kind?: SearchParam;
    readonly tier?: SearchParam;
  }>;
}

export default async function NewCampaignPage({ searchParams }: NewCampaignPageProps) {
  const session = await exchangeSession();
  const [t, query, pricing] = await Promise.all([
    getTranslations('campaigns'),
    searchParams,
    serverRequest(pricingResponse, '/campaigns/pricing'),
  ]);
  const live = livePlatformsFor(session.features);
  const platform = platformFrom(query.platform, live);
  const asked = targetKind.safeParse(single(query.kind));
  const kind =
    asked.success && campaignKindsOf(platform).includes(asked.data) ? asked.data : 'follow';
  const tier = Math.min(
    Math.max(Number.parseInt(single(query.tier) ?? '0', 10) || 0, 0),
    tierSteps.length - 1,
  );
  return (
    <>
      <PageHeader title={t('newTitle')} />
      <ServicePicker live={live} platform={platform} kind={kind} />
      <TierPicker pricing={pricing} platform={platform} kind={kind} tier={tier} />
      <CampaignForm
        platform={platform}
        targets={Number.parseInt(single(query.targets) ?? '1', 10) || 1}
        error={single(query.error)}
        campaignMinor={session.wallet?.campaign.amountMinor ?? '0'}
        transfer={session.features.walletTransfer}
        pricing={pricing}
        kind={kind}
        tier={tier}
        rewardMinor={tierRewardOf(pricing, kind, tier)}
      />
    </>
  );
}
