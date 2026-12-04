'use server';

import {
  addPoolAccountResponse,
  poolAccountResponse,
  platform,
  type Platform,
} from '@engagement-exchange/contracts';
import { redirect } from 'next/navigation';
import { localizedPath } from '@/i18n/paths';
import { actionLocale } from '@/lib/action-locale';
import { ApiRequestError } from '@/lib/api-error';
import { formText } from '@/lib/form-text';
import { serverRequest } from '@/lib/server-api';

const backToAdmin = async (query: string): Promise<never> =>
  redirect(localizedPath(`/admin?${query}`, await actionLocale()));

const failureQuery = (error: unknown): string => {
  if (!(error instanceof ApiRequestError)) throw error;
  return `error=${error.error.code}`;
};

const platformOf = (form: FormData): Platform => {
  const parsed = platform.safeParse(formText(form, 'platform'));
  return parsed.success ? parsed.data : 'tiktok';
};

export async function addPoolAccount(form: FormData): Promise<never> {
  let query: string;
  try {
    const added = await serverRequest(addPoolAccountResponse, '/admin/pool', {
      method: 'POST',
      body: { platform: platformOf(form), account: formText(form, 'account') },
    });
    query = `added=${added.status}`;
  } catch (error) {
    query = failureQuery(error);
  }
  return backToAdmin(query);
}

export async function togglePoolAccount(form: FormData): Promise<never> {
  let query = '';
  try {
    await serverRequest(
      poolAccountResponse,
      `/admin/pool/${encodeURIComponent(formText(form, 'accountId'))}`,
      {
        method: 'PATCH',
        body: { platform: platformOf(form), active: formText(form, 'active') !== 'true' },
      },
    );
  } catch (error) {
    query = failureQuery(error);
  }
  return backToAdmin(query);
}
