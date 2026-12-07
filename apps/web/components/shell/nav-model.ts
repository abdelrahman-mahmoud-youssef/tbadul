import type { MeResponse } from '@engagement-exchange/contracts';
import type { AppPath } from '@/i18n/paths';

export type NavKey =
  | 'home'
  | 'tasks'
  | 'history'
  | 'campaigns'
  | 'newCampaign'
  | 'accounts'
  | 'linkAccount'
  | 'wallet'
  | 'notifications'
  | 'settings'
  | 'security'
  | 'admin';

export type GroupKey = 'start' | 'earn' | 'advertise' | 'accounts' | 'money' | 'profile' | 'admin';

export interface NavItem {
  readonly key: NavKey;
  readonly href: AppPath;
  readonly except?: readonly AppPath[];
}

export interface NavGroup {
  readonly key: GroupKey;
  readonly items: readonly NavItem[];
}

const item = (key: NavKey, href: AppPath, except?: readonly AppPath[]): NavItem => ({
  key,
  href,
  ...(except !== undefined && { except }),
});

export const navGroupsFor = (session: MeResponse): readonly NavGroup[] => {
  const admin = session.user.role === 'admin';
  const groups: (NavGroup | false)[] = [
    { key: 'start', items: [item('home', '/home')] },
    session.exchange && {
      key: 'earn',
      items: [item('tasks', '/tasks'), item('history', '/history')],
    },
    session.exchange && {
      key: 'advertise',
      items: [
        item('campaigns', '/campaigns', ['/campaigns/new']),
        item('newCampaign', '/campaigns/new'),
      ],
    },
    {
      key: 'accounts',
      items: [
        item('accounts', '/accounts', ['/accounts/link']),
        item('linkAccount', '/accounts/link'),
      ],
    },
    session.exchange && { key: 'money', items: [item('wallet', '/wallet')] },
    {
      key: 'profile',
      items: [
        ...(session.features.settings ? [item('settings', '/settings')] : []),
        ...(admin ? [item('security', '/security')] : []),
      ],
    },
    admin && { key: 'admin', items: [item('admin', '/admin')] },
  ];
  return groups.filter((group): group is NavGroup => group !== false && group.items.length > 0);
};

export const searchItemsFor = (session: MeResponse): readonly NavItem[] => [
  ...navGroupsFor(session).flatMap((group) => group.items),
  ...(session.features.notifications ? [item('notifications', '/notifications')] : []),
];

export const barItemsFor = (session: MeResponse): readonly NavItem[] =>
  session.exchange
    ? [
        item('home', '/home'),
        item('tasks', '/tasks'),
        item('campaigns', '/campaigns'),
        item('wallet', '/wallet'),
        item('accounts', '/accounts'),
      ]
    : [item('home', '/home'), item('accounts', '/accounts')];
