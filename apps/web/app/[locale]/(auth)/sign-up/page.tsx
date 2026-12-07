import { getLocale, getTranslations } from 'next-intl/server';
import { CredentialsPage } from '@/features/auth/credentials-page';
import { localizedPath } from '@/i18n/paths';
import { redirect } from 'next/navigation';
import { destinationOf } from '@/lib/destination';
import { signedIn } from '@/lib/session';

export default async function SignUpPage({ searchParams }: PageProps<'/[locale]/sign-up'>) {
  const [t, locale, { next }] = await Promise.all([
    getTranslations('signUp'),
    getLocale(),
    searchParams,
  ]);
  const destination = destinationOf(next, localizedPath('/home', locale));
  if (await signedIn()) redirect(destination);
  return (
    <CredentialsPage
      screen={{
        mode: 'sign-up',
        title: t('title'),
        lead: t('lead'),
        submit: t('submit'),
        switchPrompt: t('switchPrompt'),
        switchLink: t('switchLink'),
        switchTo: '/sign-in',
        destination,
      }}
    />
  );
}
