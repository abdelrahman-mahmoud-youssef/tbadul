import { adminCampaignPage, campaignState } from '@engagement-exchange/contracts';
import { getTranslations } from 'next-intl/server';
import { Button } from '@/components/ui/button';
import { formatMoney } from '@/lib/money';
import { suspendCampaign, unsuspendCampaign } from './admin-actions';
import { adminRead, TwoFactorRequired } from './admin-read';
import { AdminNotice } from './user-admin';
import { fieldClass } from '@/lib/field-class';

const moderated = ['active', 'paused', 'suspended'] as const;

interface CampaignModerationProps {
  readonly state: string | undefined;
  readonly done: string | undefined;
  readonly error: string | undefined;
}

export async function CampaignModeration({ state, done, error }: CampaignModerationProps) {
  const filter = campaignState.safeParse(state);
  const [t, vocabulary, read] = await Promise.all([
    getTranslations('adminCampaigns'),
    getTranslations('exchange'),
    adminRead(
      adminCampaignPage,
      `/admin/campaigns?limit=50${filter.success ? `&state=${filter.data}` : ''}`,
    ),
  ]);
  if (!read.ok) return <TwoFactorRequired />;
  const selected = filter.success ? filter.data : '';

  return (
    <div className="flex flex-col gap-6">
      <p className="text-muted-foreground">{t('lead')}</p>
      <form className="flex flex-col gap-3 sm:flex-row sm:items-end">
        <div className="flex flex-col gap-2">
          <label htmlFor="campaign-state" className="font-medium">
            {t('filterLabel')}
          </label>
          <select id="campaign-state" name="state" defaultValue={selected} className={fieldClass}>
            <option value="">{t('all')}</option>
            {moderated.map((value) => (
              <option key={value} value={value}>
                {vocabulary(`campaignStates.${value}`)}
              </option>
            ))}
          </select>
        </div>
        <Button type="submit" variant="outline" size="lg">
          {t('filter')}
        </Button>
      </form>
      <AdminNotice
        done={done}
        error={error}
        doneCopy={{ suspended: t('done.suspended'), unsuspended: t('done.unsuspended') }}
      />

      {read.value.items.length === 0 ? (
        <p className="text-muted-foreground">{t('empty')}</p>
      ) : (
        <ul className="flex flex-col gap-3">
          {read.value.items.map(({ campaign, advertiserUserId }) => (
            <li
              key={campaign.id}
              className="flex flex-col gap-3 rounded-2xl border border-border bg-card p-5"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-lg font-bold">{campaign.title}</h2>
                <span className="rounded-full bg-secondary px-3 py-1 text-sm text-secondary-foreground">
                  {vocabulary(`campaignStates.${campaign.state}`)}
                </span>
              </div>
              <p>{t('budget', { amount: formatMoney(campaign.budget) })}</p>
              <p className="text-sm text-muted-foreground">
                {t('advertiser', { id: advertiserUserId })}
              </p>
              {campaign.state === 'suspended' ? (
                <form action={unsuspendCampaign}>
                  <input type="hidden" name="campaignId" value={campaign.id} />
                  <input type="hidden" name="state" value={selected} />
                  <Button type="submit" variant="outline">
                    {t('unsuspend')}
                  </Button>
                </form>
              ) : (
                (campaign.state === 'active' || campaign.state === 'paused') && (
                  <form
                    action={suspendCampaign}
                    className="flex flex-col gap-3 sm:flex-row sm:items-end"
                  >
                    <input type="hidden" name="campaignId" value={campaign.id} />
                    <input type="hidden" name="state" value={selected} />
                    <div className="flex flex-1 flex-col gap-2">
                      <label htmlFor={`reason-${campaign.id}`} className="font-medium">
                        {t('reasonLabel')}
                      </label>
                      <input
                        id={`reason-${campaign.id}`}
                        name="reason"
                        required
                        maxLength={500}
                        autoComplete="off"
                        className={fieldClass}
                      />
                    </div>
                    <Button type="submit" variant="outline">
                      {t('suspend')}
                    </Button>
                  </form>
                )
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
