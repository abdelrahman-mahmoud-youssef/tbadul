'use server';

import { campaignResponse, type ErrorCode } from '@engagement-exchange/contracts';
import { getLocale } from 'next-intl/server';
import { redirect } from 'next/navigation';
import { localizedPath } from '@/i18n/paths';
import { ApiRequestError } from '@/lib/api-error';
import { minorFromPounds } from '@/lib/money';
import { serverRequest } from '@/lib/server-api';

const field = (form: FormData, name: string): string => {
  const value = form.get(name);
  return typeof value === 'string' ? value.trim() : '';
};

const targetsOf = (form: FormData, count: number) =>
  Array.from({ length: count }, (_, index) => {
    const kind = field(form, `kind-${String(index)}`) === 'like' ? 'like' : 'follow';
    const value = field(form, `value-${String(index)}`);
    const reward = field(form, `reward-${String(index)}`);
    const rewardMinor = reward === '' ? null : minorFromPounds(reward);
    return {
      kind,
      ...(kind === 'follow' ? { account: value } : { url: value }),
      slots: Number.parseInt(field(form, `slots-${String(index)}`), 10),
      ...(rewardMinor !== null && { rewardMinor: rewardMinor?.toString() ?? 'invalid' }),
    };
  });

export async function createCampaign(form: FormData): Promise<never> {
  const locale = await getLocale();
  const count = Math.min(Math.max(Number.parseInt(field(form, 'targets'), 10) || 1, 1), 5);
  let failure: ErrorCode | 'invalid_reward';
  try {
    const targets = targetsOf(form, count);
    if (targets.some((target) => target.rewardMinor === 'invalid')) {
      failure = 'invalid_reward';
    } else {
      const created = await serverRequest(campaignResponse, '/campaigns', {
        method: 'POST',
        body: { platform: 'tiktok', title: field(form, 'title'), targets },
      });
      return redirect(localizedPath(`/campaigns/${created.campaign.id}`, locale));
    }
  } catch (error) {
    if (!(error instanceof ApiRequestError)) throw error;
    failure = error.error.code;
  }
  return redirect(
    localizedPath(`/campaigns/new?targets=${String(count)}&error=${failure}`, locale),
  );
}
