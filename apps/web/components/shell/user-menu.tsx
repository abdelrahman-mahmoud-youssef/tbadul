import type { MeResponse } from '@engagement-exchange/contracts';
import { ChevronDown, KeyRound, Settings } from 'lucide-react';
import { getLocale, getTranslations } from 'next-intl/server';
import { LocaleLink } from '@/i18n/locale-link';
import { localizedPath } from '@/i18n/paths';
import { SignOutButton } from './sign-out-button';

const menuId = 'user-menu';

const itemClass =
  'flex min-h-touch items-center gap-3 rounded-lg px-3 font-medium hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none [&_svg]:size-5';

export async function UserMenu({ session }: { readonly session: MeResponse }) {
  const [t, locale] = await Promise.all([getTranslations(), getLocale()]);
  const initial = Array.from(session.user.name.trim())[0] ?? '؟';
  return (
    <>
      <button
        type="button"
        popoverTarget={menuId}
        className="flex min-h-touch items-center gap-2 rounded-xl px-1.5 hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none"
      >
        <span
          aria-hidden="true"
          className="grid size-9 place-items-center rounded-full bg-secondary font-bold text-secondary-foreground"
        >
          {initial}
        </span>
        <span className="hidden max-w-32 truncate font-medium lg:inline">{session.user.name}</span>
        <span className="sr-only">{t('shell.user.menu')}</span>
        <ChevronDown aria-hidden="true" className="hidden size-4 text-muted-foreground lg:block" />
      </button>
      <div id={menuId} popover="auto" className="user-menu flex-col gap-1 p-2">
        <div className="flex flex-col px-3 py-2">
          <span className="truncate font-bold">{session.user.name}</span>
          <span dir="ltr" className="truncate text-start text-sm text-muted-foreground">
            {session.user.email}
          </span>
        </div>
        {session.features.settings && (
          <LocaleLink href="/settings" className={itemClass}>
            <Settings aria-hidden="true" />
            {t('nav.settings')}
          </LocaleLink>
        )}
        {session.user.role === 'admin' && (
          <LocaleLink href="/security" className={itemClass}>
            <KeyRound aria-hidden="true" />
            {t('nav.security')}
          </LocaleLink>
        )}
        <SignOutButton label={t('auth.signOut')} home={localizedPath('/', locale)} />
      </div>
    </>
  );
}
