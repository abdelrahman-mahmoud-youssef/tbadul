import { opsResponse } from '@engagement-exchange/contracts';
import { getTranslations } from 'next-intl/server';
import { formatDateTime, formatNumber } from '@/lib/format';
import { buttonVariants } from '@/components/ui/button';
import { runReconciliation } from './admin-actions';
import { adminRead, TwoFactorRequired } from './admin-read';

const card = 'flex flex-col gap-3 rounded-2xl border border-border bg-card p-5';

export async function OpsOverview() {
  const [t, read] = await Promise.all([
    getTranslations('adminOps'),
    adminRead(opsResponse, '/admin/ops'),
  ]);
  if (!read.ok) return <TwoFactorRequired />;
  const { queueDepth, rechecks, budgets, invariantRun } = read.value;
  const outcomes = Object.entries(rechecks).sort(([a], [b]) => a.localeCompare(b));
  const words: Readonly<Record<string, string>> = {
    recheck: t('purposes.recheck'),
    gate: t('purposes.gate'),
    spot: t('purposes.spot'),
    verified: t('outcomes.verified'),
    not_following: t('outcomes.not_following'),
    private: t('outcomes.private'),
    not_found: t('outcomes.not_found'),
    inconclusive: t('outcomes.inconclusive'),
  };
  const labelOf = (key: string): string =>
    key
      .split('.')
      .map((part) => words[part] ?? part)
      .join(' · ');

  return (
    <div className="flex flex-col gap-6">
      <p className="text-muted-foreground">{t('lead')}</p>
      <section aria-labelledby="ops-queue" className={card}>
        <h2 id="ops-queue" className="text-lg font-bold">
          {t('queueTitle')}
        </h2>
        <p className="text-3xl font-bold">{formatNumber(queueDepth)}</p>
      </section>

      <section aria-labelledby="ops-invariants" className={card}>
        <h2 id="ops-invariants" className="text-lg font-bold">
          {t('invariantsTitle')}
        </h2>
        <p className={invariantRun?.ok === false ? 'text-destructive' : undefined}>
          {invariantRun === undefined
            ? t('invariantsNever')
            : invariantRun.ok
              ? t('invariantsOk', { date: formatDateTime(invariantRun.at) })
              : t('invariantsFailed', { date: formatDateTime(invariantRun.at) })}
        </p>
        {invariantRun !== undefined && invariantRun.checks.length > 0 && (
          <ul className="grid gap-x-6 gap-y-1 sm:grid-cols-2">
            {invariantRun.checks.map((check) => (
              <li
                key={check.id}
                className={`flex justify-between gap-3 ${check.violations > 0 ? 'text-destructive' : ''}`}
              >
                <span dir="ltr">{check.id}</span>
                <span className="font-medium">
                  {check.violations === 0
                    ? t('checkPassed')
                    : t('checkFailed', { count: formatNumber(check.violations) })}
                </span>
              </li>
            ))}
          </ul>
        )}
        <form action={runReconciliation}>
          <button type="submit" className={buttonVariants({ variant: 'outline' })}>
            {t('runNow')}
          </button>
        </form>
      </section>

      <section aria-labelledby="ops-rechecks" className={card}>
        <h2 id="ops-rechecks" className="text-lg font-bold">
          {t('rechecksTitle')}
        </h2>
        {outcomes.length === 0 ? (
          <p className="text-muted-foreground">{t('noRechecks')}</p>
        ) : (
          <ul className="flex flex-col divide-y divide-border">
            {outcomes.map(([outcome, total]) => (
              <li key={outcome} className="flex justify-between gap-3 py-2">
                <span>{labelOf(outcome)}</span>
                <span className="font-bold">{formatNumber(total)}</span>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section aria-labelledby="ops-budgets" className={card}>
        <h2 id="ops-budgets" className="text-lg font-bold">
          {t('budgetsTitle')}
        </h2>
        {budgets.length === 0 ? (
          <p className="text-muted-foreground">{t('noBudgets')}</p>
        ) : (
          <ul className="flex flex-col divide-y divide-border">
            {budgets.map((budget) => (
              <li key={budget.source} className="flex justify-between gap-3 py-2">
                <span dir="ltr">{budget.source}</span>
                <span>
                  {t('budgetUse', {
                    used: formatNumber(budget.used),
                    daily: formatNumber(budget.daily ?? 0),
                  })}
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
