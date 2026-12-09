import type { PlatformAccounts } from '@engagement-exchange/contracts';
import {
  BadgeCheck,
  CheckCircle2,
  ChevronLeft,
  Clock,
  EyeOff,
  Send,
  UserRound,
} from 'lucide-react';
import { getLocale, getTranslations } from 'next-intl/server';
import { PlatformIcon } from '@/components/platform/platform-icon';
import { EmptyState } from '@/components/states/empty-state';
import { buttonVariants } from '@/components/ui/button';
import { LocaleLink } from '@/i18n/locale-link';
import { localizedPath } from '@/i18n/paths';
import { formatDateTime, formatNumber } from '@/lib/format';
import { setAccountHidden } from './hide-action';
import { LinkStartForm } from './link-start-form';
import { RemoveLinkedButton } from './remove-linked-button';

interface PlatformAccountsSectionProps {
  readonly entry: PlatformAccounts;
  readonly hide: boolean;
}

const chipClass = 'inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-sm font-medium';

export async function PlatformAccountsSection({ entry, hide }: PlatformAccountsSectionProps) {
  const [t, names, link, locale] = await Promise.all([
    getTranslations('accounts'),
    getTranslations('platforms'),
    getTranslations('link'),
    getLocale(),
  ]);
  const { platform, used, limit, accounts, rules } = entry;
  const name = names(`${platform}.name`);
  const openClaims = entry.openClaims.filter((claim) => claim.state === 'awaiting_follow');
  const full = limit > 0 && used >= limit;
  const slots = t('slotsUsed', { used: formatNumber(used), limit: formatNumber(limit) });
  const telegram = platform === 'telegram';

  return (
    <section aria-labelledby={`${platform}-title`} className="flex flex-col gap-4">
      <div className="@container flex flex-col gap-4 rounded-2xl border border-border bg-card p-5">
        <div className="flex items-center gap-3">
          <PlatformIcon id={platform} />
          <div className="flex flex-1 flex-col gap-0.5">
            <h2 id={`${platform}-title`} className="text-lg font-bold">
              {name}
            </h2>
            <p className="text-muted-foreground">{slots}</p>
          </div>
        </div>
        <div
          role="meter"
          aria-label={t('slotsTitle')}
          aria-valuemin={0}
          aria-valuemax={limit}
          aria-valuenow={used}
          aria-valuetext={slots}
          className="flex gap-1.5"
        >
          {Array.from({ length: limit }, (_, index) => (
            <span
              key={index}
              className={`h-2 flex-1 rounded-full ${index < used ? 'bg-primary' : 'bg-muted'}`}
            />
          ))}
        </div>
        {full ? (
          <p className="text-muted-foreground">{t('slotsFull')}</p>
        ) : telegram ? (
          <LocaleLink
            href="/accounts/link?platform=telegram"
            className={`${buttonVariants({ size: 'lg' })} self-start`}
          >
            <Send aria-hidden="true" className="ltr:-scale-x-100" />
            {t('telegramAdd')}
          </LocaleLink>
        ) : (
          <div className="flex flex-col gap-2 border-t border-border pt-4">
            <h3 className="font-bold">{t('addTitle')}</h3>
            <LinkStartForm
              platform={platform}
              inline
              claimPath={localizedPath('/accounts/link', locale)}
              copy={{
                label: link('accountLabel'),
                hint: names(`${platform}.accountHint`),
                submit: link('start'),
                pending: link('checking'),
                slow: link('slow'),
              }}
            />
          </div>
        )}
      </div>

      <div className="flex flex-col gap-3">
        <h3 className="font-bold">{t('listTitle', { platform: name })}</h3>
        {accounts.length === 0 && openClaims.length === 0 ? (
          <EmptyState
            icon={<UserRound aria-hidden="true" />}
            title={t('emptyTitle')}
            body={telegram ? t('emptyTelegram') : t('emptyBody')}
          />
        ) : (
          <ul className="flex flex-col divide-y divide-border rounded-2xl border border-border bg-card">
            {openClaims.map((claim) => (
              <li key={claim.id} className="flex flex-wrap items-center gap-3 p-4">
                <Clock aria-hidden="true" className="size-6 shrink-0 text-primary" />
                <span className="flex min-w-0 flex-1 flex-col gap-1">
                  <span className="truncate text-start font-medium">
                    <bdi dir="ltr">@{claim.handle}</bdi>
                  </span>
                  <span
                    className={`${chipClass} self-start bg-secondary text-secondary-foreground`}
                  >
                    {t('status.awaiting')}
                  </span>
                </span>
                <LocaleLink
                  href={`/accounts/link/${claim.id}`}
                  className={buttonVariants({ variant: 'outline' })}
                >
                  {t('continue')}
                  <ChevronLeft aria-hidden="true" className="ltr:rotate-180" />
                </LocaleLink>
              </li>
            ))}
            {accounts.map((account) => (
              <li key={account.claimId} className="flex flex-wrap items-center gap-3 p-4">
                {account.hidden ? (
                  <EyeOff aria-hidden="true" className="size-6 shrink-0 text-muted-foreground" />
                ) : (
                  <BadgeCheck aria-hidden="true" className="size-6 shrink-0 text-primary" />
                )}
                <span className="flex min-w-0 flex-1 flex-col gap-1">
                  <span className="truncate text-start font-medium">
                    <bdi dir="ltr">@{account.handle}</bdi>
                  </span>
                  <span className="flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
                    <span
                      className={`${chipClass} ${
                        account.hidden
                          ? 'bg-muted text-foreground'
                          : 'bg-secondary text-secondary-foreground'
                      }`}
                    >
                      {account.hidden ? t('status.hidden') : t('status.linked')}
                    </span>
                    {account.hidden
                      ? t('hiddenBody')
                      : t('linkedAt', { at: formatDateTime(account.linkedAt) })}
                  </span>
                </span>
                <div className="flex flex-wrap items-center gap-2">
                  {hide && (
                    <form action={setAccountHidden}>
                      <input type="hidden" name="claimId" value={account.claimId} />
                      <input type="hidden" name="platform" value={platform} />
                      <input type="hidden" name="hidden" value={String(!account.hidden)} />
                      <button type="submit" className={buttonVariants({ variant: 'outline' })}>
                        {account.hidden ? t('show') : t('hide')}
                      </button>
                    </form>
                  )}
                  <RemoveLinkedButton
                    claimId={account.claimId}
                    handle={account.handle}
                    copy={{
                      remove: t('remove'),
                      confirm: t('removeConfirm'),
                      keep: t('removeKeep'),
                      failed: t('removeFailed'),
                    }}
                  />
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>

      <div className="flex flex-col gap-3 rounded-2xl border border-border bg-card p-5">
        <h3 className="font-bold">{telegram ? t('rules.telegramTitle') : t('rules.title')}</h3>
        {telegram ? (
          <p className="text-muted-foreground">{t('rules.telegramBody')}</p>
        ) : (
          <ul className="flex flex-col gap-2">
            {rules.map(({ rule, threshold }) => (
              <li key={rule} className="flex items-start gap-2">
                <CheckCircle2 aria-hidden="true" className="mt-0.5 size-5 shrink-0 text-primary" />
                <span>{t(`rules.${rule}`, { count: formatNumber(threshold ?? 0) })}</span>
              </li>
            ))}
          </ul>
        )}
      </div>
    </section>
  );
}
