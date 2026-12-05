import { unreadNotifications } from '@engagement-exchange/contracts';
import { Bell } from 'lucide-react';
import { getTranslations } from 'next-intl/server';
import { buttonVariants } from '@/components/ui/button';
import { LocaleLink } from '@/i18n/locale-link';
import { ApiRequestError } from '@/lib/api-error';
import { formatNumber } from '@/lib/format';
import { serverRequest } from '@/lib/server-api';

const unreadCount = async (): Promise<number> => {
  try {
    return (await serverRequest(unreadNotifications, '/notifications/unread')).unread;
  } catch (error) {
    if (error instanceof ApiRequestError) return 0;
    throw error;
  }
};

export async function NotificationBell() {
  const [t, unread] = await Promise.all([getTranslations('notifications'), unreadCount()]);
  return (
    <LocaleLink
      href="/notifications"
      className={`${buttonVariants({ variant: 'ghost', size: 'icon' })} relative`}
    >
      <span className="sr-only">
        {unread === 0 ? t('bell') : t('bellUnread', { count: unread })}
      </span>
      <Bell aria-hidden="true" />
      {unread > 0 && (
        <span
          aria-hidden="true"
          className="absolute -top-0.5 -end-0.5 flex min-w-5 items-center justify-center rounded-full bg-destructive px-1 text-xs font-bold text-white"
        >
          {formatNumber(Math.min(unread, 99))}
        </span>
      )}
    </LocaleLink>
  );
}
