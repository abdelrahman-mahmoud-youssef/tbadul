import { hasLocale } from 'next-intl';
import { headers } from 'next/headers';
import { routing, type Locale } from '@/i18n/routing';

export const actionLocale = async (): Promise<Locale> => {
  const referer = (await headers()).get('referer');
  const segment = referer === null ? undefined : new URL(referer).pathname.split('/')[1];
  return hasLocale(routing.locales, segment) ? segment : routing.defaultLocale;
};
