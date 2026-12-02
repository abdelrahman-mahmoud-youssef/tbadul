import type { UserRole } from '@engagement-exchange/contracts';
import {
  History,
  ListChecks,
  Megaphone,
  Settings,
  ShieldCheck,
  UserRound,
  Wallet,
} from 'lucide-react';
import { getLocale, getTranslations } from 'next-intl/server';
import type { ReactNode } from 'react';
import { Wordmark } from '@/components/brand/wordmark';
import { ThemeSwitch } from '@/components/theme/theme-switch';
import { buttonVariants } from '@/components/ui/button';
import { LocaleLink } from '@/i18n/locale-link';
import { localizedPath } from '@/i18n/paths';
import { NavLink } from './nav-link';
import { NotificationBell } from './notification-bell';
import { SignOutButton } from './sign-out-button';

interface AppShellProps {
  readonly role: UserRole;
  readonly exchange: boolean;
  readonly notifications: boolean;
  readonly settings: boolean;
  readonly children: ReactNode;
}

type Segment = 'tasks' | 'campaigns' | 'wallet' | 'history' | 'accounts' | 'admin';

interface ShellLink {
  readonly segment: Segment;
  readonly path: `/${Segment}`;
  readonly icon: ReactNode;
}

const exchangeLinks: readonly ShellLink[] = [
  { segment: 'tasks', path: '/tasks', icon: <ListChecks aria-hidden="true" /> },
  { segment: 'campaigns', path: '/campaigns', icon: <Megaphone aria-hidden="true" /> },
  { segment: 'wallet', path: '/wallet', icon: <Wallet aria-hidden="true" /> },
  { segment: 'history', path: '/history', icon: <History aria-hidden="true" /> },
];

const accountsLink: ShellLink = {
  segment: 'accounts',
  path: '/accounts',
  icon: <UserRound aria-hidden="true" />,
};

const adminLink: ShellLink = {
  segment: 'admin',
  path: '/admin',
  icon: <ShieldCheck aria-hidden="true" />,
};

export async function AppShell({
  role,
  exchange,
  notifications,
  settings,
  children,
}: AppShellProps) {
  const [t, locale] = await Promise.all([getTranslations(), getLocale()]);
  const links = [
    ...(exchange ? exchangeLinks : []),
    accountsLink,
    ...(role === 'admin' ? [adminLink] : []),
  ];
  return (
    <div className="min-h-dvh lg:flex">
      <nav
        aria-label={t('nav.label')}
        className="fixed inset-x-0 bottom-0 z-40 border-t border-border bg-card pb-[env(safe-area-inset-bottom)] lg:sticky lg:top-0 lg:h-dvh lg:w-28 lg:shrink-0 lg:border-t-0 lg:border-e lg:pt-24 lg:pb-0"
      >
        <ul className="flex justify-center gap-1 px-2 py-1.5 sm:gap-2 sm:px-4 lg:flex-col lg:items-center lg:px-2">
          {links.map((link) => (
            <li key={link.segment} className="flex min-w-0 flex-1 sm:flex-none">
              <NavLink
                href={localizedPath(link.path, locale)}
                segment={link.segment}
                icon={link.icon}
                label={t(`nav.${link.segment}`)}
              />
            </li>
          ))}
        </ul>
      </nav>
      <div className="min-w-0 flex-1">
        <header className="flex items-center justify-between gap-4 border-b border-border px-4 pt-[env(safe-area-inset-top)] lg:px-8">
          <div className="flex h-16 items-center">
            <Wordmark />
          </div>
          <div className="flex items-center gap-1">
            {notifications && <NotificationBell />}
            {settings && (
              <LocaleLink
                href="/settings"
                aria-label={t('nav.settings')}
                className={buttonVariants({ variant: 'ghost', size: 'icon' })}
              >
                <Settings aria-hidden="true" />
              </LocaleLink>
            )}
            <ThemeSwitch />
            <SignOutButton label={t('auth.signOut')} home={localizedPath('/', locale)} />
          </div>
        </header>
        <main className="mx-auto flex w-full max-w-5xl flex-col gap-6 px-4 pt-6 pb-28 md:px-8 lg:pb-10">
          {children}
        </main>
      </div>
    </div>
  );
}
