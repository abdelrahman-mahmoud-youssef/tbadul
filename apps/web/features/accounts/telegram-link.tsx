import {
  errorCode,
  linkedAccountsResponse,
  telegramLinkResponse,
} from '@engagement-exchange/contracts';
import { CircleCheck, ExternalLink, RefreshCw } from 'lucide-react';
import { getTranslations } from 'next-intl/server';
import { Button, buttonVariants } from '@/components/ui/button';
import { LocaleLink } from '@/i18n/locale-link';
import { formatDateTime } from '@/lib/format';
import { serverRequest } from '@/lib/server-api';
import { startTelegramLink } from './telegram-link-action';

interface TelegramLinkProps {
  readonly error: string | undefined;
}

export async function TelegramLink({ error }: TelegramLinkProps) {
  const [t, errors, { link }, { platforms }] = await Promise.all([
    getTranslations('link.telegram'),
    getTranslations('errors'),
    serverRequest(telegramLinkResponse, '/telegram/link'),
    serverRequest(linkedAccountsResponse, '/linked-accounts'),
  ]);
  const linked = platforms.find((entry) => entry.platform === 'telegram')?.accounts ?? [];
  const failure = errorCode.safeParse(error);

  return (
    <section className="flex flex-col gap-5 rounded-2xl border border-border bg-card p-5">
      <p>{t('lead')}</p>
      {linked.length > 0 && (
        <div
          role="status"
          className="flex flex-col gap-2 rounded-xl border border-primary bg-secondary p-4"
        >
          <p className="flex items-center gap-2 font-bold">
            <CircleCheck aria-hidden="true" />
            {t('linkedTitle')}
          </p>
          <ul className="flex flex-col gap-1">
            {linked.map((account) => (
              <li key={account.claimId} dir="ltr" className="text-start">
                @{account.handle}
              </li>
            ))}
          </ul>
          <p>{t('linkedBody')}</p>
          <LocaleLink
            href="/tasks"
            className={`${buttonVariants({ variant: 'outline' })} self-start`}
          >
            {t('toTasks')}
          </LocaleLink>
        </div>
      )}
      <div className="flex flex-col gap-2">
        <h2 className="font-bold">{t('stepsTitle')}</h2>
        <ol className="flex list-inside list-decimal flex-col gap-1">
          <li>{t('stepOpen')}</li>
          <li>{t('stepStart')}</li>
          <li>{t('stepReturn')}</li>
        </ol>
      </div>
      {failure.success && (
        <p role="alert" className="text-destructive">
          {errors(failure.data)}
        </p>
      )}
      {link === null ? (
        <form action={startTelegramLink}>
          <Button type="submit" size="lg">
            {t('create')}
          </Button>
        </form>
      ) : (
        <div className="flex flex-col gap-3">
          <a
            href={link.url}
            target="_blank"
            rel="noopener noreferrer"
            className={`${buttonVariants({ size: 'lg' })} self-start`}
          >
            <ExternalLink aria-hidden="true" />
            {t('open')}
          </a>
          <p className="text-sm text-muted-foreground">
            {t('expiresAt', { time: formatDateTime(link.expiresAt) })}
          </p>
          <LocaleLink
            href="/accounts/link?platform=telegram"
            className={`${buttonVariants({ variant: 'outline' })} self-start`}
          >
            <RefreshCw aria-hidden="true" />
            {t('refresh')}
          </LocaleLink>
        </div>
      )}
    </section>
  );
}
