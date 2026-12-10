import { ShieldCheck } from 'lucide-react';
import { getTranslations } from 'next-intl/server';
import { PageHeader } from '@/components/shell/page-header';
import { EmptyState } from '@/components/states/empty-state';
import { buttonVariants } from '@/components/ui/button';
import { LocaleLink } from '@/i18n/locale-link';
import { TwoFactorEnrol } from '@/features/two-factor/two-factor-enrol';
import { currentSession } from '@/lib/session';

export default async function SecurityPage() {
  const [t, session] = await Promise.all([getTranslations('twoFactor'), currentSession()]);
  return (
    <>
      <PageHeader title={t('title')} />
      {session?.user.twoFactor === true ? (
        <EmptyState
          icon={<ShieldCheck aria-hidden="true" />}
          title={t('enabledTitle')}
          body={t('enabledBody')}
          action={
            <LocaleLink href="/home" className={buttonVariants({ size: 'lg' })}>
              {t('enabledAction')}
            </LocaleLink>
          }
        />
      ) : (
        <section className="flex flex-col gap-4 rounded-2xl border border-border bg-card p-5">
          <p className="text-muted-foreground">{t('lead')}</p>
          <TwoFactorEnrol
            copy={{
              passwordLabel: t('passwordLabel'),
              start: t('start'),
              starting: t('starting'),
              scanTitle: t('scanTitle'),
              scanBody: t('scanBody'),
              openApp: t('openApp'),
              qrLabel: t('qrLabel'),
              copySecret: t('copySecret'),
              copied: t('copied'),
              secretLabel: t('secretLabel'),
              backupTitle: t('backupTitle'),
              backupBody: t('backupBody'),
              codeLabel: t('codeLabel'),
              confirm: t('confirm'),
              confirming: t('confirming'),
              wrongPassword: t('wrongPassword'),
              wrongCode: t('wrongCode'),
              failed: t('failed'),
            }}
          />
        </section>
      )}
    </>
  );
}
