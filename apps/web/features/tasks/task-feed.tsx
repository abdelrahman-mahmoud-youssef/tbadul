import {
  linkedAccountsResponse,
  taskPage,
  type TargetKind,
  type TaskSort,
  type Platform,
} from '@engagement-exchange/contracts';
import { fieldClass } from '@/lib/field-class';
import { Button } from '@/components/ui/button';
import { ListChecks, UserRound } from 'lucide-react';
import { getLocale, getTranslations } from 'next-intl/server';
import { EmptyState } from '@/components/states/empty-state';
import { buttonVariants } from '@/components/ui/button';
import { LocaleLink } from '@/i18n/locale-link';
import { localizedPath, type AppPath } from '@/i18n/paths';
import { PlatformIcon } from '@/components/platform/platform-icon';
import { formatNumber } from '@/lib/format';
import { kindLabelOf } from '@/lib/platforms';
import { formatMoney } from '@/lib/money';
import { serverRequest } from '@/lib/server-api';
import { ReserveButton } from './reserve-button';

interface FeedFilters {
  readonly kind: TargetKind | undefined;
  readonly sort: TaskSort | undefined;
}

const filterQuery = (filters: FeedFilters | undefined): readonly string[] => [
  ...(filters?.kind === undefined ? [] : [`kind=${filters.kind}`]),
  ...(filters?.sort === undefined ? [] : [`sort=${filters.sort}`]),
];

interface TaskFeedProps {
  readonly filters: FeedFilters | undefined;
  readonly platform: Platform | undefined;
}

export async function TaskFeed({ filters, platform }: TaskFeedProps) {
  const feedQuery = [
    'limit=30',
    ...filterQuery(filters),
    ...(platform === undefined ? [] : [`platform=${platform}`]),
  ].join('&');
  const [t, vocabulary, platforms, locale, linked, feed] = await Promise.all([
    getTranslations('tasks'),
    getTranslations('exchange'),
    getTranslations('platforms'),
    getLocale(),
    serverRequest(linkedAccountsResponse, '/linked-accounts'),
    serverRequest(taskPage, `/tasks?${feedQuery}`),
  ]);
  const usable = linked.platforms.map((entry) => ({
    platform: entry.platform,
    accounts: entry.accounts
      .filter((account) => !account.hidden)
      .map((account) => ({ claimId: account.claimId, handle: account.handle })),
  }));
  const accounts = usable.flatMap((entry) => entry.accounts);
  const accountsOn = (id: Platform) =>
    usable.find((entry) => entry.platform === id)?.accounts ?? [];
  const linkedPlatforms = usable.filter((entry) => entry.accounts.length > 0);
  const tabQuery = filterQuery(filters);
  const tabHref = (id: Platform | undefined): AppPath => {
    const query = [...tabQuery, ...(id === undefined ? [] : [`platform=${id}`])].join('&');
    return query === '' ? '/tasks' : `/tasks?${query}`;
  };
  const tabs =
    linkedPlatforms.length < 2 ? null : (
      <nav aria-label={t('platformTabs')}>
        <ul className="flex flex-wrap gap-2">
          {[undefined, ...linkedPlatforms.map((entry) => entry.platform)].map((id) => (
            <li key={id ?? 'all'}>
              <LocaleLink
                href={tabHref(id)}
                aria-current={id === platform ? 'page' : undefined}
                className={`flex min-h-touch items-center gap-2 rounded-full border py-1 ps-1 pe-4 ${
                  id === platform
                    ? 'border-primary bg-secondary'
                    : 'border-border bg-card hover:bg-muted'
                } ${id === undefined ? 'ps-4' : ''}`}
              >
                {id !== undefined && <PlatformIcon id={id} small />}
                <span className="font-medium">
                  {id === undefined ? t('allPlatforms') : platforms(`${id}.name`)}
                </span>
              </LocaleLink>
            </li>
          ))}
        </ul>
      </nav>
    );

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
        {platform !== undefined && <input type="hidden" name="platform" value={platform} />}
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
        {tabs}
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
      {tabs}
      {filterForm}
      <ul className="grid gap-3 md:grid-cols-2">
        {feed.items.map((task) => (
          <li
            key={task.targetId}
            className="flex flex-col gap-3 rounded-2xl border border-border bg-card p-5"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="flex items-center gap-2">
                <PlatformIcon id={task.platform} small />
                <span className="rounded-full bg-secondary px-3 py-1 text-sm text-secondary-foreground">
                  {platforms(`${task.platform}.name`)} ·{' '}
                  {vocabulary(`kinds.${kindLabelOf(task.kind, task.platform)}`)}
                </span>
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
              accounts={accountsOn(task.platform)}
              tasksPath={localizedPath('/tasks', locale)}
              copy={{ reserve: t('reserve'), reserving: t('reserving'), performAs: t('performAs') }}
            />
          </li>
        ))}
      </ul>
    </>
  );
}
