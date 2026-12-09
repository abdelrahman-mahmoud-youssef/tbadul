import { reservationPage } from '@engagement-exchange/contracts';
import { History, ListChecks } from 'lucide-react';
import { getTranslations } from 'next-intl/server';
import { EmptyState } from '@/components/states/empty-state';
import { buttonVariants } from '@/components/ui/button';
import { LocaleLink } from '@/i18n/locale-link';
import { formatDateTime } from '@/lib/format';
import { formatMoney } from '@/lib/money';
import { serverRequest } from '@/lib/server-api';

export async function HistoryList() {
  const [t, vocabulary, page] = await Promise.all([
    getTranslations('history'),
    getTranslations('exchange'),
    serverRequest(reservationPage, '/reservations?limit=50'),
  ]);

  if (page.items.length === 0) {
    return (
      <EmptyState
        icon={<History aria-hidden="true" />}
        title={t('emptyTitle')}
        body={t('emptyBody')}
        action={
          <LocaleLink href="/tasks" className={buttonVariants({ size: 'lg' })}>
            <ListChecks aria-hidden="true" />
            {t('emptyAction')}
          </LocaleLink>
        }
      />
    );
  }

  return (
    <ul className="flex flex-col divide-y divide-border rounded-2xl border border-border bg-card">
      {page.items.map((reservation) => (
        <li key={reservation.id} className="flex flex-col gap-1 p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="font-bold">
              {vocabulary(`kinds.${reservation.kind}`)} ·{' '}
              <span dir="ltr">
                {reservation.account === undefined
                  ? reservation.contentUrl
                  : `@${reservation.account}`}
              </span>
            </span>
            <span>{formatMoney(reservation.reward)}</span>
          </div>
          <span className="text-muted-foreground">
            {vocabulary(`reservationStates.${reservation.state}`)}
            {reservation.state === 'held' && reservation.hold !== undefined
              ? ` · ${t('releasesOn', { date: formatDateTime(reservation.hold.endsAt) })}`
              : ''}
          </span>
          {reservation.reversalReason !== undefined && (
            <span className="text-destructive">
              {t('reason', {
                reason: vocabulary(`reversalReasons.${reservation.reversalReason}`),
              })}
            </span>
          )}
          {reservation.state === 'reserved' && (
            <LocaleLink href={`/tasks/${reservation.id}`} className="text-primary underline">
              {t('open')}
            </LocaleLink>
          )}
        </li>
      ))}
    </ul>
  );
}
