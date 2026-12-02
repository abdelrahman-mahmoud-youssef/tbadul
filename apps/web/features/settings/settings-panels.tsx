import { getTranslations } from 'next-intl/server';
import { z } from 'zod';
import { Button, buttonVariants } from '@/components/ui/button';
import { LocaleLink } from '@/i18n/locale-link';
import { authCall } from '@/lib/auth-call';
import { fieldClass } from '@/lib/field-class';
import { formatDateTime } from '@/lib/format';
import { changePassword, renameUser, signOutElsewhere } from './settings-actions';

const card = 'flex flex-col gap-4 rounded-2xl border border-border bg-card p-5';

const sessions = z.array(
  z.object({
    id: z.string(),
    userAgent: z.string().nullish(),
    createdAt: z.coerce.date(),
  }),
);

const current = z.object({ session: z.object({ id: z.string() }) });

const deviceOf = (agent: string | null | undefined): string => {
  if (agent === null || agent === undefined) return '';
  const browser = /(Edg|Firefox|Chrome|Safari)\/[\d.]+/.exec(agent)?.[1] ?? '';
  const system = /(Android|iPhone|iPad|Windows|Mac OS X|Linux)/.exec(agent)?.[1] ?? '';
  return [browser.replace('Edg', 'Edge'), system].filter(Boolean).join(' · ');
};

interface SettingsPanelsProps {
  readonly name: string;
  readonly done: string | undefined;
  readonly error: string | undefined;
}

export async function SettingsPanels({ name, done, error }: SettingsPanelsProps) {
  const [t, listed, mine] = await Promise.all([
    getTranslations('settings'),
    authCall('/list-sessions'),
    authCall('/get-session'),
  ]);
  const devices = sessions.safeParse(listed.payload);
  const own = current.safeParse(mine.payload);
  const currentId = own.success ? own.data.session.id : '';
  const notice =
    error !== undefined
      ? t(
          `errors.${z.enum(['name', 'password', 'mismatch', 'sessions']).catch('name').parse(error)}`,
        )
      : done !== undefined
        ? t(`done.${z.enum(['name', 'password', 'sessions']).catch('name').parse(done)}`)
        : '';

  return (
    <div className="flex flex-col gap-6">
      <p
        role="status"
        className={`empty:hidden ${error === undefined ? 'text-primary' : 'text-destructive'}`}
      >
        {notice}
      </p>
      <form action={renameUser} className={card} aria-labelledby="settings-name">
        <h2 id="settings-name" className="text-lg font-bold">
          {t('nameTitle')}
        </h2>
        <label htmlFor="settings-name-field" className="font-medium">
          {t('nameLabel')}
        </label>
        <input
          id="settings-name-field"
          name="name"
          required
          maxLength={80}
          defaultValue={name}
          autoComplete="name"
          className={fieldClass}
        />
        <Button type="submit" size="lg" className="self-start">
          {t('saveName')}
        </Button>
      </form>

      <form action={changePassword} className={card} aria-labelledby="settings-password">
        <h2 id="settings-password" className="text-lg font-bold">
          {t('passwordTitle')}
        </h2>
        {(
          [
            ['currentPassword', 'current-password'],
            ['newPassword', 'new-password'],
            ['confirmPassword', 'new-password'],
          ] as const
        ).map(([field, autoComplete]) => (
          <div key={field} className="flex flex-col gap-2">
            <label htmlFor={`settings-${field}`} className="font-medium">
              {t(`${field}Label`)}
            </label>
            <input
              id={`settings-${field}`}
              name={field}
              type="password"
              required
              minLength={field === 'currentPassword' ? undefined : 8}
              autoComplete={autoComplete}
              dir="ltr"
              className={`${fieldClass} text-start`}
            />
          </div>
        ))}
        <Button type="submit" size="lg" className="self-start">
          {t('savePassword')}
        </Button>
      </form>

      <section aria-labelledby="settings-sessions" className={card}>
        <h2 id="settings-sessions" className="text-lg font-bold">
          {t('sessionsTitle')}
        </h2>
        <ul className="flex flex-col divide-y divide-border">
          {(devices.success ? devices.data : []).map((device) => (
            <li key={device.id} className="flex flex-wrap items-center justify-between gap-2 py-3">
              <span dir="ltr">{deviceOf(device.userAgent) || t('unknownDevice')}</span>
              <span className="text-sm text-muted-foreground">
                {device.id === currentId
                  ? t('thisDevice')
                  : t('since', { date: formatDateTime(device.createdAt.toISOString()) })}
              </span>
            </li>
          ))}
        </ul>
        <form action={signOutElsewhere}>
          <Button type="submit" size="lg" variant="outline">
            {t('signOutOthers')}
          </Button>
        </form>
      </section>

      <section aria-labelledby="settings-security" className={card}>
        <h2 id="settings-security" className="text-lg font-bold">
          {t('securityTitle')}
        </h2>
        <p className="text-muted-foreground">{t('securityBody')}</p>
        <LocaleLink
          href="/security"
          className={`${buttonVariants({ size: 'lg', variant: 'outline' })} self-start`}
        >
          {t('securityLink')}
        </LocaleLink>
      </section>
    </div>
  );
}
