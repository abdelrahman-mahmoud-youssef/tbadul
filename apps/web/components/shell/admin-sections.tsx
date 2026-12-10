import type { MeResponse } from '@engagement-exchange/contracts';
import { getTranslations } from 'next-intl/server';
import { LocaleLink } from '@/i18n/locale-link';
import type { AppPath } from '@/i18n/paths';
import { currentSession } from '@/lib/session';

export type AdminSection = 'overview' | 'users' | 'campaigns' | 'payouts' | 'ops' | 'settings';

type Needs = 'nothing' | 'exchange' | 'withdrawals';

const sections: readonly (readonly [AdminSection | 'security', AppPath, Needs])[] = [
  ['overview', '/admin', 'nothing'],
  ['security', '/security', 'nothing'],
  ['users', '/admin/users', 'exchange'],
  ['campaigns', '/admin/campaigns', 'exchange'],
  ['payouts', '/admin/payouts', 'withdrawals'],
  ['ops', '/admin/ops', 'exchange'],
  ['settings', '/admin/settings', 'nothing'],
];

const shown = (needs: Needs, session: MeResponse | null): boolean =>
  needs === 'nothing' ||
  (session?.exchange === true && (needs === 'exchange' || session.features.withdrawals));

export async function AdminSections({ current }: { readonly current: AdminSection }) {
  const [t, session] = await Promise.all([getTranslations('adminNav'), currentSession()]);
  return (
    <nav aria-label={t('label')}>
      <ul className="flex flex-wrap gap-2">
        {sections
          .filter(([, , needs]) => shown(needs, session))
          .map(([key, path]) => (
            <li key={key}>
              <LocaleLink
                href={path}
                aria-current={key === current ? 'page' : undefined}
                className={`flex min-h-touch items-center rounded-full px-4 font-medium transition-colors focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none ${
                  key === current
                    ? 'bg-secondary text-secondary-foreground'
                    : 'text-muted-foreground hover:bg-muted hover:text-foreground'
                }`}
              >
                {t(key)}
              </LocaleLink>
            </li>
          ))}
      </ul>
    </nav>
  );
}
