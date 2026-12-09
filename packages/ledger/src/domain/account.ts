type UserAccountKind =
  | 'user_wallet'
  | 'user_pending'
  | 'user_campaign'
  | 'user_earnings'
  | 'user_earnings_pending'
  | 'payout_in_flight';

export type AccountRef =
  | {
      readonly kind: UserAccountKind;
      readonly userId: string;
    }
  | { readonly kind: 'campaign_escrow'; readonly campaignId: string }
  | { readonly kind: 'provider_clearing'; readonly provider: string }
  | { readonly kind: 'platform_revenue' | 'promo_pool' };

export const accountKey = (ref: AccountRef): string => {
  switch (ref.kind) {
    case 'user_wallet':
    case 'user_pending':
    case 'user_campaign':
    case 'user_earnings':
    case 'user_earnings_pending':
    case 'payout_in_flight':
      return `${ref.kind}:${ref.userId}`;
    case 'campaign_escrow':
      return `${ref.kind}:${ref.campaignId}`;
    case 'provider_clearing':
      return `${ref.kind}:${ref.provider}`;
    case 'platform_revenue':
    case 'promo_pool':
      return ref.kind;
  }
};

const trackedKinds: ReadonlySet<AccountRef['kind']> = new Set([
  'user_wallet',
  'user_pending',
  'user_campaign',
  'user_earnings',
  'user_earnings_pending',
  'campaign_escrow',
  'payout_in_flight',
]);

export const isTracked = (ref: AccountRef): boolean => trackedKinds.has(ref.kind);
