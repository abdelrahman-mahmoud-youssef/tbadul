'use server';

import { hideRequest, platform } from '@engagement-exchange/contracts';
import { redirect } from 'next/navigation';
import { localizedPath } from '@/i18n/paths';
import { actionLocale } from '@/lib/action-locale';
import { ApiRequestError } from '@/lib/api-error';
import { formText } from '@/lib/form-text';
import { serverRequest } from '@/lib/server-api';

const outcomeOf = async (form: FormData): Promise<string> => {
  const hidden = formText(form, 'hidden') === 'true';
  try {
    await serverRequest(
      hideRequest,
      `/linked-accounts/${encodeURIComponent(formText(form, 'claimId'))}/hidden`,
      { method: 'PATCH', body: { hidden } },
    );
    return hidden ? 'done=hidden' : 'done=shown';
  } catch (error) {
    if (!(error instanceof ApiRequestError)) throw error;
    return `error=${error.error.code}`;
  }
};

export async function setAccountHidden(form: FormData): Promise<never> {
  const query = await outcomeOf(form);
  const selected = platform.catch('tiktok').parse(formText(form, 'platform'));
  redirect(localizedPath(`/accounts?platform=${selected}&${query}`, await actionLocale()));
}
