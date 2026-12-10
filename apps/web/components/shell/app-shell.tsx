import type { MeResponse } from '@engagement-exchange/contracts';
import { Menu } from 'lucide-react';
import { getLocale, getTranslations } from 'next-intl/server';
import type { ReactNode } from 'react';
import { ThemeSwitch } from '@/components/theme/theme-switch';
import { localizedPath } from '@/i18n/paths';
import { HeaderTitle } from './header-title';
import { NavLink } from './nav-link';
import { barItemsFor, navGroupsFor, searchItemsFor } from './nav-model';
import { NotificationBell } from './notification-bell';
import { SearchLauncher } from './search-launcher';
import { navIcons, Sidebar, sidebarId } from './sidebar';
import { AnnouncementSlot } from './announcement-slot';
import { SiteFooter } from './site-footer';
import { UserMenu } from './user-menu';

interface AppShellProps {
  readonly session: MeResponse;
  readonly children: ReactNode;
}

export async function AppShell({ session, children }: AppShellProps) {
  const [t, locale] = await Promise.all([getTranslations(), getLocale()]);
  const groupOf = new Map(
    navGroupsFor(session).flatMap((group) =>
      group.items.map((entry) => [entry.key, t(`nav.groups.${group.key}`)] as const),
    ),
  );
  const routes = searchItemsFor(session).map((entry) => ({
    href: localizedPath(entry.href, locale),
    label: t(`nav.${entry.key}`),
    group: groupOf.get(entry.key) ?? '',
    ...(entry.except !== undefined && {
      except: entry.except.map((path) => localizedPath(path, locale)),
    }),
  }));
  return (
    <div className="min-h-dvh lg:grid lg:grid-cols-[18rem_minmax(0,1fr)]">
      <Sidebar session={session} />
      <div className="flex min-w-0 flex-col">
        {session.features.announcementBanner && <AnnouncementSlot />}
        <header className="sticky top-0 z-30 border-b border-border bg-background/95 pt-[env(safe-area-inset-top)] backdrop-blur">
          <div className="mx-auto flex h-16 w-full max-w-5xl items-center gap-2 px-4 md:px-8">
            <button
              type="button"
              popoverTarget={sidebarId}
              className="grid size-touch shrink-0 place-items-center rounded-lg hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none lg:hidden"
            >
              <Menu aria-hidden="true" className="size-6" />
              <span className="sr-only">{t('shell.openMenu')}</span>
            </button>
            <div className="min-w-0 flex-1">
              <HeaderTitle
                entries={routes}
                root={{
                  href: localizedPath('/home', locale),
                  label: t('shell.root'),
                }}
                label={t('shell.breadcrumb')}
              />
            </div>
            <SearchLauncher
              entries={routes.map(({ href, label, group }) => ({
                href,
                label,
                group,
              }))}
              copy={{
                open: t('shell.search.open'),
                placeholder: t('shell.search.placeholder'),
                label: t('shell.search.label'),
                results: t('shell.search.results'),
                empty: t('shell.search.empty'),
                close: t('shell.search.close'),
              }}
            />
            <div className="lg:hidden">
              <ThemeSwitch />
            </div>
            {session.features.notifications && <NotificationBell />}
            <UserMenu session={session} />
          </div>
        </header>
        <main className="mx-auto flex w-full max-w-5xl flex-1 flex-col gap-6 px-4 pt-6 pb-10 md:px-8">
          {children}
        </main>
        <SiteFooter year={new Date().getFullYear()} />
      </div>
      <nav
        aria-label={t('shell.bar')}
        className="fixed inset-x-0 bottom-0 z-40 border-t border-border bg-card pb-[env(safe-area-inset-bottom)] lg:hidden"
      >
        <ul className="flex justify-center gap-1 px-2 py-1.5">
          {barItemsFor(session).map((entry) => (
            <li key={entry.key} className="flex min-w-0 flex-1 md:max-w-28">
              <NavLink
                variant="bar"
                href={localizedPath(entry.href, locale)}
                icon={navIcons[entry.key]}
                label={t(`nav.${entry.key}`)}
              />
            </li>
          ))}
        </ul>
      </nav>
    </div>
  );
}
