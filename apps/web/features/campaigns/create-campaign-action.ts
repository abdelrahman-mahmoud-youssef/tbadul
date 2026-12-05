'use server';

import { campaignResponse, platform, type ErrorCode } from '@engagement-exchange/contracts';
import { redirect } from 'next/navigation';
import { localizedPath } from '@/i18n/paths';
import { actionLocale } from '@/lib/action-locale';
import { ApiRequestError } from '@/lib/api-error';
import { formText } from '@/lib/form-text';
import { minorFromPounds } from '@/lib/money';
import { serverRequest } from '@/lib/server-api';

const targetsOf = (form: FormData, count: number) =>
  Array.from({ length: count }, (_, index) => {
    const kind = formText(form, `kind-${String(index)}`) === 'like' ? 'like' : 'follow';
    const value = formText(form, `value-${String(index)}`);
    const reward = formText(form, `reward-${String(index)}`);
    const rewardMinor = reward === '' ? null : minorFromPounds(reward);
    return {
      kind,
      ...(kind === 'follow' ? { account: value } : { url: value }),
      slots: Number.parseInt(formText(form, `slots-${String(index)}`), 10),
      ...(rewardMinor !== null && { rewardMinor: rewardMinor?.toString() ?? 'invalid' }),
    };
  });

export async function createCampaign(form: FormData): Promise<never> {
  const locale = await actionLocale();
  const count = Math.min(Math.max(Number.parseInt(formText(form, 'targets'), 10) || 1, 1), 5);
  const chosen = platform.safeParse(formText(form, 'platform'));
  const on = chosen.success ? chosen.data : 'tiktok';
  let failure: ErrorCode | 'invalid_reward' | 'telegram_bot_not_admin';
  try {
    const targets = targetsOf(form, count);
    if (targets.some((target) => target.rewardMinor === 'invalid')) {
      failure = 'invalid_reward';
    } else {
      const created = await serverRequest(campaignResponse, '/campaigns', {
        method: 'POST',
        body: { platform: on, title: formText(form, 'title'), targets },
      });
      return redirect(localizedPath(`/campaigns/${created.campaign.id}`, locale));
    }
  } catch (error) {
    if (!(error instanceof ApiRequestError)) throw error;
    failure =
      error.error.code === 'campaign_invalid' &&
      error.error.details.issues.some((issue) => issue.endsWith('telegram_bot_not_admin'))
        ? 'telegram_bot_not_admin'
        : error.error.code;
  }
  return redirect(
    localizedPath(
      `/campaigns/new?platform=${on}&targets=${String(count)}&error=${failure}`,
      locale,
    ),
  );
}
