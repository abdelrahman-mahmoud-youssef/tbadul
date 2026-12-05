'use server';

import { telegramLinkResponse, type ErrorCode } from '@engagement-exchange/contracts';
import { redirect } from 'next/navigation';
import { localizedPath } from '@/i18n/paths';
import { actionLocale } from '@/lib/action-locale';
import { ApiRequestError } from '@/lib/api-error';
import { serverRequest } from '@/lib/server-api';

const linkPage = '/accounts/link?platform=telegram';

export async function startTelegramLink(): Promise<never> {
  const locale = await actionLocale();
  let failure: ErrorCode;
  try {
    await serverRequest(telegramLinkResponse, '/telegram/link', { method: 'POST' });
    return redirect(localizedPath(linkPage, locale));
  } catch (error) {
    if (!(error instanceof ApiRequestError)) throw error;
    failure = error.error.code;
  }
  return redirect(localizedPath(`${linkPage}&error=${failure}`, locale));
}
