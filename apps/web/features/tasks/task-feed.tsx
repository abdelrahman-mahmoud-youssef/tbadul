import {
  linkedAccountsResponse,
  taskPage,
  type TargetKind,
  type TaskSort,
} from '@engagement-exchange/contracts';
import { fieldClass } from '@/lib/field-class';
import { Button } from '@/components/ui/button';
import { ListChecks, UserRound } from 'lucide-react';
import { getLocale, getTranslations } from 'next-intl/server';
import { EmptyState } from '@/components/states/empty-state';
import { buttonVariants } from '@/components/ui/button';
import { LocaleLink } from '@/i18n/locale-link';
import { localizedPath } from '@/i18n/paths';
import { formatNumber } from '@/lib/format';
import { kindLabelOf } from '@/lib/platforms';
import { formatMoney } from '@/lib/money';
import { serverRequest } from '@/lib/server-api';
import { ReserveButton } from './reserve-button';

interface FeedFilters {
  readonly kind: TargetKind | undefined;
  readonly sort: TaskSort | undefined;
}

const feedQuery = (filters: FeedFilters | undefined): string =>
  [
    'limit=30',
    ...(filters?.kind === undefined ? [] : [`kind=${filters.kind}`]),
    ...(filters?.sort === undefined ? [] : [`sort=${filters.sort}`]),
  ].join('&');

export async function TaskFeed({ filters }: { readonly filters: FeedFilters | undefined }) {
  const [t, vocabulary, platforms, locale, linked, feed] = await Promise.all([
    getTranslations('tasks'),
    getTranslations('exchange'),
    getTranslations('platforms'),
    getLocale(),
    serverRequest(linkedAccountsResponse, '/linked-accounts'),
    serverRequest(taskPage, `/tasks?${feedQuery(filters)}`),
  ]);
  const accounts = linked.platforms
    .flatMap((entry) => entry.accounts)
    .filter((account) => !account.hidden)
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

  const filterForm =
    filters === undefined ? null : (
      <form className="flex flex-col gap-3 rounded-2xl border border-border bg-card p-4 sm:flex-row sm:items-end">
        <div className="flex flex-1 flex-col gap-2">
          <label htmlFor="feed-kind" className="font-medium">
            {t('filterKind')}
          </label>
          <select
            id="feed-kind"
            name="kind"
            defaultValue={filters.kind ?? ''}
            className={fieldClass}
          >
            <option value="">{t('allKinds')}</option>
            <option value="follow">{vocabulary('kinds.follow')}</option>
            <option value="like">{vocabulary('kinds.like')}</option>
          </select>
        </div>
        <div className="flex flex-1 flex-col gap-2">
          <label htmlFor="feed-sort" className="font-medium">
            {t('sortLabel')}
          </label>
          <select
            id="feed-sort"
            name="sort"
            defaultValue={filters.sort ?? 'fair'}
            className={fieldClass}
          >
            <option value="fair">{t('sortFair')}</option>
            <option value="reward">{t('sortReward')}</option>
          </select>
        </div>
        <Button type="submit" variant="outline" size="lg">
          {t('applyFilters')}
        </Button>
      </form>
    );

  if (feed.items.length === 0) {
    return (
      <>
        {filterForm}
        <EmptyState
          icon={<ListChecks aria-hidden="true" />}
          title={t('emptyTitle')}
          body={t('emptyBody')}
          action={
            <LocaleLink href="/accounts" className={buttonVariants({ size: 'lg' })}>
              <UserRound aria-hidden="true" />
              {t('emptyAction')}
            </LocaleLink>
          }
        />
      </>
    );
  }

  return (
    <>
      {filterForm}
      <ul className="grid gap-3 md:grid-cols-2">
        {feed.items.map((task) => (
          <li
            key={task.targetId}
            className="flex flex-col gap-3 rounded-2xl border border-border bg-card p-5"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="rounded-full bg-secondary px-3 py-1 text-sm text-secondary-foreground">
                {vocabulary(`kinds.${kindLabelOf(task.kind, task.platform)}`)}
                {task.platform !== 'tiktok' && ` · ${platforms(`${task.platform}.name`)}`}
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
    </>
  );
}
