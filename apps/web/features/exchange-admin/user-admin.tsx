import { randomUUID } from 'node:crypto';
import {
  adminUserSearch,
  errorCode,
  userExchangeSummary,
  type UserExchangeSummary,
} from '@engagement-exchange/contracts';
import { getTranslations } from 'next-intl/server';
import { notFound } from 'next/navigation';
import { Button } from '@/components/ui/button';
import { LocaleLink } from '@/i18n/locale-link';
import { ApiRequestError } from '@/lib/api-error';
import { formatDateTime } from '@/lib/format';
import { formatMoney } from '@/lib/money';
import { adjustWallet, findUser, freezeUser, unfreezeUser } from './admin-actions';
import { adminRead, TwoFactorRequired, type AdminRead } from './admin-read';
import { fieldClass } from '@/lib/field-class';

interface Feedback {
  readonly done: string | undefined;
  readonly error: string | undefined;
}

export async function AdminNotice({
  done,
  error,
  doneCopy,
}: Feedback & { readonly doneCopy: Readonly<Record<string, string>> }) {
  const [t, errors] = await Promise.all([getTranslations('adminUsers'), getTranslations('errors')]);
  const failure = errorCode.safeParse(error);
  const text =
    error === 'invalid_amount'
      ? t('invalidAmount')
      : failure.success
        ? errors(failure.data)
        : done === undefined
          ? ''
          : (doneCopy[done] ?? '');
  return (
    <p
      role="status"
      className={`empty:hidden ${error === undefined ? 'text-primary' : 'text-destructive'}`}
    >
      {text}
    </p>
  );
}

export async function UserLookup({ term, error }: { term?: string; error?: string }) {
  const t = await getTranslations('adminUsers');
  const found =
    term !== undefined && error === undefined && term.trim().length >= 2
      ? await adminRead(adminUserSearch, `/admin/users/search?q=${encodeURIComponent(term)}`)
      : undefined;
  return (
    <section className="flex flex-col gap-4 rounded-2xl border border-border bg-card p-5">
      <p className="text-muted-foreground">{t('lead')}</p>
      <form action={findUser} className="flex flex-col gap-3 sm:flex-row sm:items-end">
        <div className="flex flex-1 flex-col gap-2">
          <label htmlFor="admin-user-search" className="font-medium">
            {t('searchLabel')}
          </label>
          <input
            id="admin-user-search"
            name="q"
            required
            minLength={2}
            maxLength={100}
            defaultValue={term}
            autoComplete="off"
            aria-invalid={error !== undefined}
            className={fieldClass}
          />
        </div>
        <Button type="submit" size="lg">
          {t('find')}
        </Button>
      </form>
      <AdminNotice done={undefined} error={error} doneCopy={{}} />
      {found?.ok === true && found.value.items.length > 0 && (
        <ul
          aria-label={t('resultsLabel')}
          className="flex flex-col divide-y divide-border rounded-xl border border-border"
        >
          {found.value.items.map((user) => (
            <li key={user.id}>
              <LocaleLink
                href={`/admin/users/${user.id}`}
                className="flex min-h-touch flex-col justify-center px-4 py-2 hover:bg-muted"
              >
                <span className="font-medium">{user.name}</span>
                <span dir="ltr" className="text-start text-sm text-muted-foreground">
                  {user.email}
                </span>
              </LocaleLink>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

const readSummary = async (id: string): Promise<AdminRead<UserExchangeSummary>> => {
  try {
    return await adminRead(userExchangeSummary, `/admin/users/${id}/exchange`);
  } catch (error) {
    if (error instanceof ApiRequestError && error.error.code === 'not_found') notFound();
    throw error;
  }
};

export async function UserDetail({ id, done, error }: Feedback & { readonly id: string }) {
  const [t, vocabulary, read] = await Promise.all([
    getTranslations('adminUsers'),
    getTranslations('exchange'),
    readSummary(id),
  ]);
  if (!read.ok) return <TwoFactorRequired />;
  const { strikes, freeze, wallet } = read.value;

  return (
    <div className="flex flex-col gap-6">
      <p dir="ltr" className="text-start text-muted-foreground">
        {id}
      </p>
      <AdminNotice
        done={done}
        error={error}
        doneCopy={{
          frozen: t('done.frozen'),
          unfrozen: t('done.unfrozen'),
          credited: t('done.credited'),
        }}
      />

      <section
        aria-labelledby="user-wallet"
        className="flex flex-col gap-3 rounded-2xl border border-border bg-card p-5"
      >
        <h2 id="user-wallet" className="text-lg font-bold">
          {t('walletTitle')}
        </h2>
        <dl className="grid gap-3 md:grid-cols-4">
          {(
            [
              ['campaign', wallet.campaign],
              ['earnings', wallet.earnings],
              ['pending', wallet.pending],
              ['committed', wallet.committed],
            ] as const
          ).map(([key, amount]) => (
            <div key={key} className="flex flex-col gap-1">
              <dt className="text-muted-foreground">{t(key)}</dt>
              <dd className="text-xl font-bold">{formatMoney(amount)}</dd>
            </div>
          ))}
        </dl>
      </section>

      <section
        aria-labelledby="user-credit"
        className="flex flex-col gap-4 rounded-2xl border border-border bg-card p-5"
      >
        <div className="flex flex-col gap-1">
          <h2 id="user-credit" className="text-lg font-bold">
            {t('creditTitle')}
          </h2>
          <p className="text-muted-foreground">{t('creditLead')}</p>
        </div>
        <form action={adjustWallet} className="grid gap-4 sm:grid-cols-2">
          <input type="hidden" name="userId" value={id} />
          <input type="hidden" name="reference" value={randomUUID()} />
          <div className="flex flex-col gap-2">
            <label htmlFor="credit-amount" className="font-medium">
              {t('amountLabel')}
            </label>
            <input
              id="credit-amount"
              name="amount"
              inputMode="decimal"
              dir="ltr"
              required
              autoComplete="off"
              className={`${fieldClass} text-start`}
            />
          </div>
          <div className="flex flex-col gap-2">
            <label htmlFor="credit-direction" className="font-medium">
              {t('directionLabel')}
            </label>
            <select id="credit-direction" name="direction" className={fieldClass}>
              <option value="credit">{t('credit')}</option>
              <option value="debit">{t('debit')}</option>
            </select>
          </div>
          <div className="flex flex-col gap-2 sm:col-span-2">
            <label htmlFor="credit-wallet" className="font-medium">
              {t('walletLabel')}
            </label>
            <select id="credit-wallet" name="wallet" className={fieldClass}>
              <option value="campaign">{t('campaign')}</option>
              <option value="earnings">{t('earnings')}</option>
            </select>
          </div>
          <div className="flex flex-col gap-2 sm:col-span-2">
            <label htmlFor="credit-memo" className="font-medium">
              {t('memoLabel')}
            </label>
            <input
              id="credit-memo"
              name="memo"
              required
              maxLength={500}
              autoComplete="off"
              className={fieldClass}
            />
          </div>
          <Button type="submit" size="lg" className="sm:col-span-2">
            {t('submitCredit')}
          </Button>
        </form>
      </section>

      <section
        aria-labelledby="user-freeze"
        className="flex flex-col gap-4 rounded-2xl border border-border bg-card p-5"
      >
        <h2 id="user-freeze" className="text-lg font-bold">
          {t('freezeTitle')}
        </h2>
        {freeze === undefined ? (
          <>
            <p>{t('notFrozen')}</p>
            <form action={freezeUser} className="flex flex-col gap-3 sm:flex-row sm:items-end">
              <input type="hidden" name="userId" value={id} />
              <div className="flex flex-1 flex-col gap-2">
                <label htmlFor="freeze-reason" className="font-medium">
                  {t('reasonLabel')}
                </label>
                <input
                  id="freeze-reason"
                  name="reason"
                  required
                  maxLength={500}
                  autoComplete="off"
                  className={fieldClass}
                />
              </div>
              <Button type="submit" size="lg" variant="outline">
                {t('freeze')}
              </Button>
            </form>
          </>
        ) : (
          <>
            <p>
              {t('frozenSince', {
                date: formatDateTime(freeze.createdAt),
                reason: freeze.reason,
              })}
            </p>
            <form action={unfreezeUser}>
              <input type="hidden" name="userId" value={id} />
              <Button type="submit" size="lg" variant="outline">
                {t('unfreeze')}
              </Button>
            </form>
          </>
        )}
      </section>

      <section
        aria-labelledby="user-strikes"
        className="flex flex-col gap-3 rounded-2xl border border-border bg-card p-5"
      >
        <h2 id="user-strikes" className="text-lg font-bold">
          {t('strikesTitle')}
        </h2>
        {strikes.length === 0 ? (
          <p className="text-muted-foreground">{t('noStrikes')}</p>
        ) : (
          <ul className="flex flex-col divide-y divide-border">
            {strikes.map((strike) => (
              <li key={strike.id} className="flex flex-wrap justify-between gap-2 py-2">
                <span>{vocabulary(`strikeReasons.${strike.reason}`)}</span>
                <span className="text-muted-foreground">{formatDateTime(strike.createdAt)}</span>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
