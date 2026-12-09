import type { MeResponse } from '@engagement-exchange/contracts';
import {
  ChevronDown,
  History,
  House,
  Link2,
  ListChecks,
  Megaphone,
  Bell,
  Plus,
  Settings,
  ShieldCheck,
  UserRound,
  Wallet,
  X,
  KeyRound,
} from 'lucide-react';
import { getLocale, getTranslations } from 'next-intl/server';
import type { ReactNode } from 'react';
import { Wordmark } from '@/components/brand/wordmark';
import { ThemeSwitch } from '@/components/theme/theme-switch';
import { localizedPath } from '@/i18n/paths';
import { NavLink } from './nav-link';
import { navGroupsFor, type NavKey } from './nav-model';
import { WalletCard } from './wallet-card';

export const sidebarId = 'app-sidebar';

export const navIcons: Record<NavKey, ReactNode> = {
  home: <House aria-hidden="true" />,
  tasks: <ListChecks aria-hidden="true" />,
  history: <History aria-hidden="true" />,
  campaigns: <Megaphone aria-hidden="true" />,
  newCampaign: <Plus aria-hidden="true" />,
  accounts: <UserRound aria-hidden="true" />,
  linkAccount: <Link2 aria-hidden="true" />,
  wallet: <Wallet aria-hidden="true" />,
  notifications: <Bell aria-hidden="true" />,
  settings: <Settings aria-hidden="true" />,
  security: <KeyRound aria-hidden="true" />,
  admin: <ShieldCheck aria-hidden="true" />,
};

export async function Sidebar({ session }: { readonly session: MeResponse }) {
  const [t, locale] = await Promise.all([getTranslations(), getLocale()]);
  const initial = Array.from(session.user.name.trim())[0] ?? '؟';
  return (
    <aside
      id={sidebarId}
      popover="auto"
      aria-label={t('shell.sidebar')}
      className="app-sidebar flex-col gap-4 p-4"
    >
      <div className="flex items-center justify-between gap-2">
        <Wordmark href="/home" />
        <button
          type="button"
          popoverTarget={sidebarId}
          popoverTargetAction="hide"
          className="grid size-touch place-items-center rounded-lg text-muted-foreground hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none lg:hidden"
        >
          <X aria-hidden="true" className="size-5" />
          <span className="sr-only">{t('shell.closeMenu')}</span>
        </button>
      </div>
      <div className="flex items-center gap-3 rounded-2xl bg-muted p-3">
        <span
          aria-hidden="true"
          className="grid size-10 shrink-0 place-items-center rounded-full bg-primary text-lg font-bold text-primary-foreground"
        >
          {initial}
        </span>
        <span className="flex min-w-0 flex-col">
          <span className="truncate font-bold">{session.user.name}</span>
          <span dir="ltr" className="truncate text-start text-sm text-muted-foreground">
            {session.user.email}
          </span>
        </span>
      </div>
      {session.wallet !== undefined && <WalletCard wallet={session.wallet} />}
      <nav aria-label={t('nav.label')} className="flex flex-1 flex-col gap-1">
        {navGroupsFor(session).map((group) => {
          const links = (
            <ul className="flex flex-col gap-1 pb-2">
              {group.items.map((entry) => (
                <li key={entry.key}>
                  <NavLink
                    variant="side"
                    href={localizedPath(entry.href, locale)}
                    except={(entry.except ?? []).map((path) => localizedPath(path, locale))}
                    icon={navIcons[entry.key]}
                    label={t(`nav.${entry.key}`)}
                  />
                </li>
              ))}
            </ul>
          );
          return group.key === 'start' ? (
            <div key={group.key}>{links}</div>
          ) : (
            <details key={group.key} open className="group flex flex-col">
              <summary className="flex min-h-touch cursor-pointer list-none items-center justify-between gap-2 rounded-xl px-3 text-sm font-bold text-muted-foreground hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none [&::-webkit-details-marker]:hidden">
                {t(`nav.groups.${group.key}`)}
                <ChevronDown
                  aria-hidden="true"
                  className="size-4 transition-transform group-open:rotate-180"
                />
              </summary>
              {links}
            </details>
          );
        })}
      </nav>
      <div className="flex items-center justify-between gap-2 border-t border-border pt-3">
        <span className="font-medium text-muted-foreground">{t('shell.theme')}</span>
        <ThemeSwitch />
      </div>
    </aside>
  );
}
