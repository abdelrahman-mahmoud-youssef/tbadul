'use server';

import { walletResponse } from '@engagement-exchange/contracts';
import { redirect } from 'next/navigation';
import { localizedPath } from '@/i18n/paths';
import { actionLocale } from '@/lib/action-locale';
import { ApiRequestError } from '@/lib/api-error';
import { formText } from '@/lib/form-text';
import { minorFromPounds } from '@/lib/money';
import { serverRequest } from '@/lib/server-api';

const outcomeOf = async (form: FormData): Promise<string> => {
  const minor = minorFromPounds(formText(form, 'amount'));
  if (minor === undefined || minor === 0n) return 'transferError=invalid_amount';
  try {
    await serverRequest(walletResponse, '/wallet/transfers', {
      method: 'POST',
      body: { amountMinor: minor.toString(), key: formText(form, 'key') },
    });
    return 'transfer=done';
  } catch (error) {
    if (!(error instanceof ApiRequestError)) throw error;
    return `transferError=${error.error.code}`;
  }
};

export async function transferEarnings(form: FormData): Promise<never> {
  const query = await outcomeOf(form);
  redirect(localizedPath(`/wallet?${query}#transfer-title`, await actionLocale()));
}
