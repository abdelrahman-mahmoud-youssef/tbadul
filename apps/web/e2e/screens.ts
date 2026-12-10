import messages from '../messages/ar.json' with { type: 'json' };
import type { Role } from './session';

export interface Screen {
  readonly name: string;
  readonly path: string;
  readonly heading: string;
  readonly as?: Role;
  readonly status?: 404;
}

export const screens: readonly Screen[] = [
  { name: 'landing', path: '/', heading: messages.landing.headline },
  { name: 'sign-in', path: '/sign-in', heading: messages.signIn.title },
  { name: 'sign-up', path: '/sign-up', heading: messages.signUp.title },
  { name: 'not-found', path: '/no-such-page', heading: messages.notFound.title, status: 404 },
  { name: 'home', path: '/home', heading: messages.home.title, as: 'user' },
  { name: 'accounts', path: '/accounts', heading: messages.accounts.title, as: 'user' },
  { name: 'admin', path: '/admin', heading: messages.admin.title, as: 'admin' },
  {
    name: 'security',
    path: '/security',
    heading: messages.twoFactor.title,
    as: 'admin',
  },
  {
    name: 'admin-settings',
    path: '/admin/settings',
    heading: messages.adminSettings.title,
    as: 'secure-admin',
  },
  {
    name: 'admin-users',
    path: '/admin/users',
    heading: messages.adminUsers.title,
    as: 'secure-admin',
  },
  {
    name: 'admin-campaigns',
    path: '/admin/campaigns',
    heading: messages.adminCampaigns.title,
    as: 'secure-admin',
  },
  {
    name: 'admin-payouts',
    path: '/admin/payouts',
    heading: messages.adminPayouts.title,
    as: 'secure-admin',
  },
  { name: 'admin-ops', path: '/admin/ops', heading: messages.adminOps.title, as: 'secure-admin' },
  { name: 'campaigns', path: '/campaigns', heading: messages.campaigns.title, as: 'user' },
  {
    name: 'campaign-new',
    path: '/campaigns/new',
    heading: messages.campaigns.newTitle,
    as: 'user',
  },
  { name: 'wallet', path: '/wallet', heading: messages.wallet.title, as: 'user' },
  { name: 'tasks', path: '/tasks', heading: messages.tasks.title, as: 'user' },
  { name: 'history', path: '/history', heading: messages.history.title, as: 'user' },
  { name: 'settings', path: '/settings', heading: messages.settings.title, as: 'user' },
  {
    name: 'notifications',
    path: '/notifications',
    heading: messages.notifications.title,
    as: 'user',
  },
];
