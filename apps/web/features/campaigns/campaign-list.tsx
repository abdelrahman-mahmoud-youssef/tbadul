import { campaignPage, type Campaign } from '@engagement-exchange/contracts';
import { Megaphone, Plus } from 'lucide-react';
import { getTranslations } from 'next-intl/server';
import { PlatformIcon } from '@/components/platform/platform-icon';
import { EmptyState } from '@/components/states/empty-state';
import { buttonVariants } from '@/components/ui/button';
import { LocaleLink } from '@/i18n/locale-link';
import { formatNumber } from '@/lib/format';
import { formatMoney } from '@/lib/money';
import { serverRequest } from '@/lib/server-api';

const doneOf = (campaign: Campaign) =>
  campaign.targets.reduce(
    (sum, target) => sum + target.progress.released + target.progress.held,
    0,
  );

const totalOf = (campaign: Campaign) =>
  campaign.targets.reduce((sum, target) => sum + target.slotsTotal, 0);

export async function CampaignList() {
  const [t, vocabulary, page] = await Promise.all([
    getTranslations('campaigns'),
    getTranslations('exchange'),
    serverRequest(campaignPage, '/campaigns?limit=50'),
  ]);
  const create = (
    <LocaleLink href="/campaigns/new" className={buttonVariants({ size: 'lg' })}>
      <Plus aria-hidden="true" />
      {t('create')}
    </LocaleLink>
  );

  if (page.items.length === 0) {
    return (
      <EmptyState
        icon={<Megaphone aria-hidden="true" />}
        title={t('emptyTitle')}
        body={t('emptyBody')}
        action={create}
      />
    );
  }

  return (
    <div className="flex flex-col gap-4">
      <div>{create}</div>
      <ul className="grid gap-3 lg:grid-cols-2">
        {page.items.map((campaign) => {
          const done = doneOf(campaign);
          const total = totalOf(campaign);
          return (
            <li key={campaign.id}>
              <LocaleLink
                href={`/campaigns/${campaign.id}`}
                className="flex flex-col gap-3 rounded-2xl border border-border bg-card p-5 transition-colors hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex min-w-0 items-center gap-3">
                    <PlatformIcon id={campaign.platform} small />
                    <h2 className="truncate text-lg font-bold">{campaign.title}</h2>
                  </div>
                  <span className="rounded-full bg-secondary px-3 py-1 text-sm text-secondary-foreground">
                    {vocabulary(`campaignStates.${campaign.state}`)}
                  </span>
                </div>
                <progress
                  className="h-2 w-full overflow-hidden rounded-full [&::-moz-progress-bar]:bg-primary [&::-webkit-progress-bar]:bg-muted [&::-webkit-progress-value]:bg-primary"
                  max={total}
                  value={done}
                  aria-label={t('progress', {
                    done: formatNumber(done),
                    total: formatNumber(total),
                  })}
                />
                <div className="flex flex-wrap justify-between gap-2 text-muted-foreground">
                  <span>
                    {t('progress', { done: formatNumber(done), total: formatNumber(total) })}
                  </span>
                  <span>
                    {t('budget')}: {formatMoney(campaign.budget)}
                  </span>
                </div>
              </LocaleLink>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
