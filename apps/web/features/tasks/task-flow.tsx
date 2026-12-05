import { reservationResponse } from '@engagement-exchange/contracts';
import { ExternalLink } from 'lucide-react';
import { getTranslations } from 'next-intl/server';
import { buttonVariants } from '@/components/ui/button';
import { formatDateTime } from '@/lib/format';
import { kindLabelOf } from '@/lib/platforms';
import { formatMoney } from '@/lib/money';
import { serverRequest } from '@/lib/server-api';
import { millisecondsUntil } from '@/lib/wait';
import { TaskVerify } from './task-verify';

export async function TaskFlow({ id }: { readonly id: string }) {
  const [t, vocabulary, platforms, { reservation }] = await Promise.all([
    getTranslations('tasks'),
    getTranslations('exchange'),
    getTranslations('platforms'),
    serverRequest(reservationResponse, `/reservations/${id}`),
  ]);
  const profileBase = {
    tiktok: 'https://www.tiktok.com/@',
    instagram: 'https://www.instagram.com/',
    telegram: 'https://t.me/',
  } as const;
  const link =
    reservation.account === undefined
      ? reservation.contentUrl
      : `${profileBase[reservation.platform]}${reservation.account}`;
  const platformName = platforms(`${reservation.platform}.name`);
  const account = `@${reservation.account ?? ''}`;

  return (
    <section className="flex flex-col gap-4 rounded-2xl border border-border bg-card p-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="rounded-full bg-secondary px-3 py-1 text-sm text-secondary-foreground">
          {vocabulary(`kinds.${kindLabelOf(reservation.kind, reservation.platform)}`)}
        </span>
        <span>
          {t('reward')}: <strong>{formatMoney(reservation.reward)}</strong>
        </span>
      </div>

      {reservation.state === 'reserved' && (
        <>
          <p className="text-lg">
            {reservation.kind !== 'follow'
              ? t('likeInstruction')
              : reservation.platform === 'telegram'
                ? t('joinInstruction', { account, platform: platformName })
                : t('followInstruction', { account, platform: platformName })}
          </p>
          {link !== undefined && (
            <a
              href={link}
              target="_blank"
              rel="noopener noreferrer"
              className={`${buttonVariants({ variant: 'outline', size: 'lg' })} self-start`}
            >
              <ExternalLink aria-hidden="true" />
              {t('openPlatform', { platform: platformName })}
            </a>
          )}
          <p className="text-muted-foreground">
            {t('expiresAt', { time: formatDateTime(reservation.expiresAt) })}
          </p>
          <TaskVerify
            reservationId={reservation.id}
            waitMs={
              reservation.nextSubmitAt === undefined
                ? 0
                : millisecondsUntil(reservation.nextSubmitAt)
            }
            copy={{
              verify: t('verify'),
              verifying: t('verifying'),
              slow: t('slow'),
              waitLabel: t('waitLabel', { time: '{time}' }),
              cancel: t('cancel'),
              outcomes: {
                not_following: t('outcomes.not_following'),
                private: t('outcomes.private'),
                not_found: t('outcomes.not_found'),
              },
            }}
          />
        </>
      )}

      {reservation.state === 'held' && reservation.hold !== undefined && (
        <div role="status" className="flex flex-col gap-1">
          <h2 className="text-lg font-bold">{t('heldTitle')}</h2>
          <p>{t('heldBody', { date: formatDateTime(reservation.hold.endsAt) })}</p>
        </div>
      )}

      {reservation.state !== 'reserved' && reservation.state !== 'held' && (
        <p>{t('closed', { state: vocabulary(`reservationStates.${reservation.state}`) })}</p>
      )}
    </section>
  );
}
