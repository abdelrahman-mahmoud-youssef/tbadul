import {
  notificationPage,
  reversalReason,
  strikeReason,
  type Notification,
} from '@engagement-exchange/contracts';
import { getTranslations } from 'next-intl/server';
import { Button, buttonVariants } from '@/components/ui/button';
import { LocaleLink } from '@/i18n/locale-link';
import type { AppPath } from '@/i18n/paths';
import { formatDateTime } from '@/lib/format';
import { formatMoney } from '@/lib/money';
import { serverRequest } from '@/lib/server-api';
import { markAllNotificationsRead, markNotificationRead } from './notification-actions';

const destinationOf = (item: Notification): AppPath => {
  switch (item.kind) {
    case 'campaign_completed':
    case 'campaign_suspended':
      return item.subjectId === undefined ? '/campaigns' : `/campaigns/${item.subjectId}`;
    case 'credit_added':
    case 'withdrawals_frozen':
    case 'payout_settled':
    case 'payout_failed':
      return '/wallet';
    case 'reward_released':
    case 'reward_reversed':
    case 'task_expired':
    case 'strike_recorded':
      return '/history';
  }
};

export async function NotificationList({ cursor }: { readonly cursor: string | undefined }) {
  const [t, vocabulary, page] = await Promise.all([
    getTranslations('notifications'),
    getTranslations('exchange'),
    serverRequest(
      notificationPage,
      `/notifications?limit=20${cursor === undefined ? '' : `&cursor=${cursor}`}`,
    ),
  ]);
  const reasonOf = (item: Notification): string => {
    const reversal = reversalReason.safeParse(item.reason);
    if (item.kind === 'reward_reversed' && reversal.success) {
      return vocabulary(`reversalReasons.${reversal.data}`);
    }
    const strike = strikeReason.safeParse(item.reason);
    if (item.kind === 'strike_recorded' && strike.success) {
      return vocabulary(`strikeReasons.${strike.data}`);
    }
    return item.reason ?? '';
  };
  const textOf = (item: Notification): string =>
    t(`kinds.${item.kind}`, {
      amount: item.amount === undefined ? '' : formatMoney(item.amount),
      title: item.title ?? '',
      reason: reasonOf(item),
    });
  const unread = page.items.some((item) => !item.read);

  return (
    <div className="flex flex-col gap-4">
      {unread && (
        <form action={markAllNotificationsRead}>
          <Button type="submit" variant="outline" size="lg">
            {t('markAll')}
          </Button>
        </form>
      )}
      {page.items.length === 0 ? (
        <p className="text-muted-foreground">{t('empty')}</p>
      ) : (
        <ul className="flex flex-col divide-y divide-border rounded-2xl border border-border bg-card">
          {page.items.map((item) => (
            <li key={item.id} className="flex flex-wrap items-center justify-between gap-3 p-4">
              <div className="flex min-w-0 flex-1 flex-col gap-1">
                <LocaleLink
                  href={destinationOf(item)}
                  className={`underline-offset-4 hover:underline ${item.read ? '' : 'font-bold'}`}
                >
                  {!item.read && <span className="sr-only">{t('unreadLabel')} </span>}
                  {textOf(item)}
                </LocaleLink>
                <span className="text-sm text-muted-foreground">
                  {formatDateTime(item.createdAt)}
                </span>
              </div>
              {!item.read && (
                <form action={markNotificationRead}>
                  <input type="hidden" name="id" value={item.id} />
                  <Button type="submit" variant="ghost" size="lg">
                    {t('markRead')}
                  </Button>
                </form>
              )}
            </li>
          ))}
        </ul>
      )}
      {page.nextCursor !== undefined && (
        <LocaleLink
          href={`/notifications?cursor=${page.nextCursor}`}
          className={buttonVariants({ variant: 'outline', size: 'lg' })}
        >
          {t('older')}
        </LocaleLink>
      )}
    </div>
  );
}
