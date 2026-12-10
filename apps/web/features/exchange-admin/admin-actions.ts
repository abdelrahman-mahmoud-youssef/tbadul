'use server';

import {
  adjustmentResponse,
  announcementResponse,
  adminCampaignResponse,
  adminPayoutResponse,
  adminUserSearch,
  reconcileResponse,
  userExchangeSummary,
  walletKind,
} from '@engagement-exchange/contracts';
import { redirect } from 'next/navigation';
import { z } from 'zod';
import { localizedPath, type AppPath } from '@/i18n/paths';
import { actionLocale } from '@/lib/action-locale';
import { ApiRequestError } from '@/lib/api-error';
import { formText } from '@/lib/form-text';
import { minorFromPounds } from '@/lib/money';
import { serverRequest } from '@/lib/server-api';

const go = async (path: AppPath): Promise<never> =>
  redirect(localizedPath(path, await actionLocale()));

const outcome = async (work: () => Promise<unknown>, done: string): Promise<string> => {
  try {
    await work();
    return `done=${done}`;
  } catch (error) {
    if (!(error instanceof ApiRequestError)) throw error;
    return `error=${error.error.code}`;
  }
};

const userPath = (form: FormData): AppPath =>
  `/admin/users/${encodeURIComponent(formText(form, 'userId'))}`;

export async function findUser(form: FormData): Promise<never> {
  const term = formText(form, 'q').trim();
  const query = `q=${encodeURIComponent(term)}`;
  let path: AppPath;
  try {
    const { items } = await serverRequest(adminUserSearch, `/admin/users/search?${query}`);
    const [only] = items;
    path =
      items.length === 1 && only !== undefined
        ? `/admin/users/${only.id}`
        : items.length === 0
          ? `/admin/users?error=not_found&${query}`
          : `/admin/users?${query}`;
  } catch (error) {
    if (!(error instanceof ApiRequestError)) throw error;
    path = `/admin/users?error=${error.error.code}&${query}`;
  }
  return go(path);
}

export async function freezeUser(form: FormData): Promise<never> {
  const query = await outcome(
    () =>
      serverRequest(userExchangeSummary, `${userPath(form)}/freeze`, {
        method: 'POST',
        body: { reason: formText(form, 'reason') },
      }),
    'frozen',
  );
  return go(`${userPath(form)}?${query}`);
}

export async function unfreezeUser(form: FormData): Promise<never> {
  const query = await outcome(
    () => serverRequest(userExchangeSummary, `${userPath(form)}/unfreeze`, { method: 'POST' }),
    'unfrozen',
  );
  return go(`${userPath(form)}?${query}`);
}

export async function adjustWallet(form: FormData): Promise<never> {
  const minor = minorFromPounds(formText(form, 'amount'));
  if (minor === undefined || minor === 0n) return go(`${userPath(form)}?error=invalid_amount`);
  const sign = formText(form, 'direction') === 'debit' ? '-' : '';
  const query = await outcome(
    () =>
      serverRequest(adjustmentResponse, '/admin/adjustments', {
        method: 'POST',
        body: {
          reference: formText(form, 'reference'),
          userId: formText(form, 'userId'),
          amountMinor: `${sign}${minor.toString()}`,
          wallet: walletKind.catch('campaign').parse(formText(form, 'wallet')),
          memo: formText(form, 'memo'),
        },
      }),
    'credited',
  );
  return go(`${userPath(form)}?${query}`);
}

const campaignPath = (form: FormData): `/${string}` =>
  `/admin/campaigns/${encodeURIComponent(formText(form, 'campaignId'))}`;

const backToCampaigns = (form: FormData, query: string): AppPath => {
  const state = formText(form, 'state');
  return `/admin/campaigns?${query}${state === '' ? '' : `&state=${encodeURIComponent(state)}`}`;
};

export async function suspendCampaign(form: FormData): Promise<never> {
  const query = await outcome(
    () =>
      serverRequest(adminCampaignResponse, `${campaignPath(form)}/suspend`, {
        method: 'POST',
        body: { reason: formText(form, 'reason') },
      }),
    'suspended',
  );
  return go(backToCampaigns(form, query));
}

export async function unsuspendCampaign(form: FormData): Promise<never> {
  const query = await outcome(
    () =>
      serverRequest(adminCampaignResponse, `${campaignPath(form)}/unsuspend`, { method: 'POST' }),
    'unsuspended',
  );
  return go(backToCampaigns(form, query));
}

const payoutPath = (form: FormData): AppPath =>
  `/admin/payouts/${encodeURIComponent(formText(form, 'payoutId'))}`;

export async function settlePayout(form: FormData): Promise<never> {
  const query = await outcome(
    () =>
      serverRequest(adminPayoutResponse, `${payoutPath(form)}/settle`, {
        method: 'POST',
        body: { reference: formText(form, 'reference') },
      }),
    'settled',
  );
  return go(`${payoutPath(form)}?${query}`);
}

export async function failPayout(form: FormData): Promise<never> {
  const query = await outcome(
    () =>
      serverRequest(adminPayoutResponse, `${payoutPath(form)}/fail`, {
        method: 'POST',
        body: { reason: formText(form, 'reason') },
      }),
    'failed',
  );
  return go(`${payoutPath(form)}?${query}`);
}

export async function runReconciliation(): Promise<never> {
  const query = await outcome(
    () => serverRequest(reconcileResponse, '/admin/ops/reconcile', { method: 'POST' }),
    'reconciled',
  );
  return go(`/admin/ops?${query}`);
}

export async function publishAnnouncement(form: FormData): Promise<never> {
  const url = formText(form, 'url').trim();
  const label = formText(form, 'label').trim();
  const query = await outcome(
    () =>
      serverRequest(announcementResponse, '/admin/announcement', {
        method: 'PUT',
        body: {
          body: formText(form, 'body'),
          ...(url !== '' && { link: { url, label } }),
        },
      }),
    'published',
  );
  return go(`/admin/settings?${query}`);
}

export async function retireAnnouncement(): Promise<never> {
  const query = await outcome(
    () => serverRequest(z.undefined(), '/admin/announcement', { method: 'DELETE' }),
    'retired',
  );
  return go(`/admin/settings?${query}`);
}
