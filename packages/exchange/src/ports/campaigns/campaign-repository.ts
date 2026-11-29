import type {
  Campaign,
  CampaignDraft,
  CampaignState,
  TargetDraft,
} from '../../domain/campaigns/campaign.ts';

export interface CampaignListFilter {
  readonly advertiserUserId?: string;
  readonly state?: CampaignState;
  readonly limit: number;
  readonly before?: string;
}

export interface CampaignRepository {
  insert(draft: CampaignDraft): Promise<Campaign>;
  find(id: string): Promise<Campaign | undefined>;
  lock(id: string): Promise<Campaign | undefined>;
  replaceTargets(id: string, targets: readonly TargetDraft[]): Promise<Campaign>;
  save(campaign: Campaign): Promise<Campaign>;
  list(filter: CampaignListFilter): Promise<readonly Campaign[]>;
  endedBefore(now: number, limit: number): Promise<readonly string[]>;
}

export interface CampaignActivity {
  open(campaignId: string): Promise<{ readonly reserved: number; readonly holding: number }>;
}

export interface CampaignScope {
  readonly campaigns: CampaignRepository;
  readonly activity: CampaignActivity;
}
