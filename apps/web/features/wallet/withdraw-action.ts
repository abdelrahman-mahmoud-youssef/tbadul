'use server';

import { payoutResponse } from '@engagement-exchange/contracts';
import { redirect } from 'next/navigation';
import { localizedPath } from '@/i18n/paths';
import { actionLocale } from '@/lib/action-locale';
import { ApiRequestError } from '@/lib/api-error';
import { formText } from '@/lib/form-text';
import { minorFromPounds } from '@/lib/money';
import { serverRequest } from '@/lib/server-api';

const outcomeOf = async (form: FormData): Promise<string> => {
  const minor = minorFromPounds(formText(form, 'amount'));
  if (minor === undefined || minor === 0n) return 'error=invalid_amount';
  try {
    await serverRequest(payoutResponse, '/wallet/payouts', {
      method: 'POST',
      body: {
        amountMinor: minor.toString(),
        channel: formText(form, 'channel'),
        destination: formText(form, 'destination'),
      },
    });
    return 'done=requested';
  } catch (error) {
    if (!(error instanceof ApiRequestError)) throw error;
    return `error=${error.error.code}`;
  }
};

export async function requestWithdrawal(form: FormData): Promise<never> {
  const query = await outcomeOf(form);
  redirect(localizedPath(`/wallet?${query}#withdraw-title`, await actionLocale()));
}
