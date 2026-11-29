import { linkedAccountsResponse, taskPage } from '@engagement-exchange/contracts';
import { ListChecks, UserRound } from 'lucide-react';
import { getLocale, getTranslations } from 'next-intl/server';
import { EmptyState } from '@/components/states/empty-state';
import { buttonVariants } from '@/components/ui/button';
import { LocaleLink } from '@/i18n/locale-link';
import { localizedPath } from '@/i18n/paths';
import { formatNumber } from '@/lib/format';
import { formatMoney } from '@/lib/money';
import { serverRequest } from '@/lib/server-api';
import { ReserveButton } from './reserve-button';

export async function TaskFeed() {
  const [t, vocabulary, locale, linked, feed] = await Promise.all([
    getTranslations('tasks'),
    getTranslations('exchange'),
    getLocale(),
    serverRequest(linkedAccountsResponse, '/linked-accounts'),
    serverRequest(taskPage, '/tasks?limit=30'),
  ]);
  const accounts = linked.platforms
    .flatMap((entry) => entry.accounts)
    .map((account) => ({ claimId: account.claimId, handle: account.handle }));

  if (accounts.length === 0) {
    return (
      <EmptyState
        icon={<UserRound aria-hidden="true" />}
        title={t('linkFirstTitle')}
        body={t('linkFirstBody')}
        action={
          <LocaleLink href="/accounts/link" className={buttonVariants({ size: 'lg' })}>
            {t('linkFirst')}
          </LocaleLink>
        }
      />
    );
  }

  if (feed.items.length === 0) {
    return (
      <EmptyState
        icon={<ListChecks aria-hidden="true" />}
        title={t('emptyTitle')}
        body={t('emptyBody')}
      />
    );
  }

  return (
    <ul className="grid gap-3 md:grid-cols-2">
      {feed.items.map((task) => (
        <li
          key={task.targetId}
          className="flex flex-col gap-3 rounded-2xl border border-border bg-card p-5"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="rounded-full bg-secondary px-3 py-1 text-sm text-secondary-foreground">
              {vocabulary(`kinds.${task.kind}`)}
            </span>
            <span className="text-muted-foreground">
              {t('slotsOpen', { count: formatNumber(task.slotsOpen) })}
            </span>
          </div>
          <p dir="ltr" className="truncate text-start font-bold">
            {task.account === undefined ? task.contentUrl : `@${task.account}`}
          </p>
          <p>
            {t('reward')}: <strong>{formatMoney(task.reward)}</strong>
          </p>
          <ReserveButton
            targetId={task.targetId}
            accounts={accounts}
            tasksPath={localizedPath('/tasks', locale)}
            copy={{ reserve: t('reserve'), reserving: t('reserving'), performAs: t('performAs') }}
          />
        </li>
      ))}
    </ul>
  );
}
