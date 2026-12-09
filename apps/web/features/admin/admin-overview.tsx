import {
  errorCode,
  fallbacksResponse,
  poolAddition,
  poolResponse,
} from '@engagement-exchange/contracts';
import { ShieldCheck } from 'lucide-react';
import { getTranslations } from 'next-intl/server';
import { EmptyState } from '@/components/states/empty-state';
import { formatDateTime, formatNumber } from '@/lib/format';
import { serverRequest } from '@/lib/server-api';
import { Button, buttonVariants } from '@/components/ui/button';
import { addPoolAccount, togglePoolAccount } from './pool-actions';
import { fieldClass as baseField } from '@/lib/field-class';

interface AdminOverviewProps {
  readonly added: string | undefined;
  readonly error: string | undefined;
}

const fieldClass = `${baseField} text-start`;

export async function AdminOverview({ added, error }: AdminOverviewProps) {
  const addition = poolAddition.safeParse(added);
  const failure = errorCode.safeParse(error);
  const [t, errors, platforms, { pools }, { counts }] = await Promise.all([
    getTranslations('admin'),
    getTranslations('errors'),
    getTranslations('platforms'),
    serverRequest(poolResponse, '/admin/pool'),
    serverRequest(fallbacksResponse, '/admin/fallbacks'),
  ]);
  const accounts = pools.flatMap((pool) =>
    pool.accounts.map((account) => ({ ...account, platform: pool.platform })),
  );
  const choosing = pools.length > 1;

  return (
    <div className="flex flex-col gap-6">
      <section
        aria-labelledby="pool-add"
        className="flex flex-col gap-4 rounded-2xl border border-border bg-card p-5"
      >
        <div className="flex flex-col gap-1">
          <h2 id="pool-add" className="text-lg font-bold">
            {t('addTitle')}
          </h2>
          <p className="text-muted-foreground">{t('addLead')}</p>
        </div>
        <form action={addPoolAccount} className="flex flex-col gap-4">
          {choosing ? (
            <div className="flex flex-col gap-2">
              <label htmlFor="pool-platform" className="font-medium">
                {platforms('choose')}
              </label>
              <select id="pool-platform" name="platform" className={fieldClass}>
                {pools.map((pool) => (
                  <option key={pool.platform} value={pool.platform}>
                    {platforms(`${pool.platform}.name`)}
                  </option>
                ))}
              </select>
            </div>
          ) : (
            <input type="hidden" name="platform" value="tiktok" />
          )}
          <div className="flex flex-col gap-2">
            <label htmlFor="pool-account" className="font-medium">
              {t('addLabel')}
            </label>
            <input
              id="pool-account"
              name="account"
              dir="ltr"
              autoComplete="off"
              autoCapitalize="none"
              spellCheck={false}
              required
              maxLength={200}
              placeholder="@username"
              aria-describedby="pool-account-hint"
              aria-invalid={failure.success}
              className={fieldClass}
            />
            <p id="pool-account-hint" className="text-sm text-muted-foreground">
              {t('addHint')}
            </p>
          </div>
          <p
            role="status"
            className={`empty:hidden ${failure.success ? 'text-destructive' : 'text-primary'}`}
          >
            {failure.success
              ? errors(failure.data)
              : addition.success
                ? t(`added.${addition.data}`)
                : ''}
          </p>
          <Button type="submit" size="lg">
            {t('addSubmit')}
          </Button>
        </form>
      </section>

      <section aria-labelledby="pool-list" className="flex flex-col gap-3">
        <h2 id="pool-list" className="text-lg font-bold">
          {t('poolTitle')}
        </h2>
        {accounts.length === 0 ? (
          <EmptyState
            icon={<ShieldCheck aria-hidden="true" />}
            title={t('emptyTitle')}
            body={t('emptyBody')}
            action={
              <a href="#pool-account" className={buttonVariants({ size: 'lg' })}>
                {t('emptyAction')}
              </a>
            }
          />
        ) : (
          <ul className="flex flex-col gap-3">
            {accounts.map((account) => (
              <li
                key={account.accountId}
                className="@container rounded-2xl border border-border bg-card p-4"
              >
                <div className="flex flex-col gap-3 @sm:flex-row @sm:items-center">
                  <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                    <span className="truncate text-start font-bold">
                      <bdi dir="ltr">
                        {account.handle === undefined ? account.accountId : `@${account.handle}`}
                      </bdi>
                    </span>
                    <span className="text-sm text-muted-foreground">
                      {choosing && `${platforms(`${account.platform}.name`)} · `}
                      {account.active ? t('active') : t('inactive')}
                      {' · '}
                      {t('assigned', { count: formatNumber(account.assignedCount) })}
                    </span>
                  </div>
                  <form action={togglePoolAccount}>
                    <input type="hidden" name="accountId" value={account.accountId} />
                    <input type="hidden" name="platform" value={account.platform} />
                    <input type="hidden" name="active" value={String(account.active)} />
                    <Button type="submit" variant="outline">
                      {account.active ? t('deactivate') : t('activate')}
                    </Button>
                  </form>
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section
        aria-labelledby="fallbacks"
        className="flex flex-col gap-3 rounded-2xl border border-border bg-card p-5"
      >
        <div className="flex flex-col gap-1">
          <h2 id="fallbacks" className="text-lg font-bold">
            {t('fallbacksTitle')}
          </h2>
          <p className="text-muted-foreground">{t('fallbacksLead')}</p>
        </div>
        {counts.length === 0 ? (
          <p className="text-muted-foreground">{t('fallbacksEmpty')}</p>
        ) : (
          <ul className="flex flex-col divide-y divide-border">
            {counts.map((entry) => (
              <li
                key={`${entry.source}-${entry.hour}`}
                className="flex items-center justify-between gap-3 py-2"
              >
                <span dir="ltr" className="font-medium">
                  {entry.source}
                </span>
                <span className="text-sm text-muted-foreground">{formatDateTime(entry.hour)}</span>
                <span className="font-bold">{formatNumber(entry.count)}</span>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
