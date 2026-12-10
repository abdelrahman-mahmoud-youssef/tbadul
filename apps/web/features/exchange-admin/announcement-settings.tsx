import { announcementResponse, errorCode } from '@engagement-exchange/contracts';
import { getTranslations } from 'next-intl/server';
import { Button } from '@/components/ui/button';
import { fieldClass } from '@/lib/field-class';
import { publishAnnouncement, retireAnnouncement } from './admin-actions';
import { adminRead, TwoFactorRequired } from './admin-read';

interface AnnouncementSettingsProps {
  readonly done: string | undefined;
  readonly error: string | undefined;
}

export async function AnnouncementSettings({ done, error }: AnnouncementSettingsProps) {
  const [t, errors, read] = await Promise.all([
    getTranslations('adminSettings.announcement'),
    getTranslations('errors'),
    adminRead(announcementResponse, '/admin/announcement'),
  ]);
  if (!read.ok) return <TwoFactorRequired />;
  const { announcement } = read.value;
  const failure = errorCode.safeParse(error);
  const notice = failure.success
    ? errors(failure.data)
    : done === 'published'
      ? t('published')
      : done === 'retired'
        ? t('retired')
        : '';

  return (
    <section
      aria-labelledby="announcement-title"
      className="flex flex-col gap-4 rounded-2xl border border-border bg-card p-5"
    >
      <div className="flex flex-col gap-1">
        <h2 id="announcement-title" className="text-lg font-bold">
          {t('title')}
        </h2>
        <p className="text-muted-foreground">{t('lead')}</p>
      </div>
      <p
        role="status"
        className={`empty:hidden ${failure.success ? 'text-destructive' : 'text-primary'}`}
      >
        {notice}
      </p>
      <div className="flex flex-col gap-2 rounded-xl bg-muted p-4">
        <h3 className="font-bold">{t('liveTitle')}</h3>
        <p>{announcement === null ? t('none') : announcement.body}</p>
        {announcement !== null && (
          <form action={retireAnnouncement}>
            <Button type="submit" variant="outline">
              {t('retire')}
            </Button>
          </form>
        )}
      </div>
      <form action={publishAnnouncement} className="grid gap-4 sm:grid-cols-2">
        <div className="flex flex-col gap-2 sm:col-span-2">
          <label htmlFor="announcement-body" className="font-medium">
            {t('bodyLabel')}
          </label>
          <textarea
            id="announcement-body"
            name="body"
            required
            maxLength={280}
            rows={3}
            className={`${fieldClass} py-2`}
          />
        </div>
        <div className="flex flex-col gap-2">
          <label htmlFor="announcement-url" className="font-medium">
            {t('urlLabel')}
          </label>
          <input
            id="announcement-url"
            name="url"
            type="url"
            dir="ltr"
            autoComplete="off"
            placeholder="https://"
            className={`${fieldClass} text-start`}
          />
        </div>
        <div className="flex flex-col gap-2">
          <label htmlFor="announcement-label" className="font-medium">
            {t('labelLabel')}
          </label>
          <input
            id="announcement-label"
            name="label"
            maxLength={40}
            autoComplete="off"
            className={fieldClass}
          />
        </div>
        <Button type="submit" size="lg" className="sm:col-span-2">
          {t('publish')}
        </Button>
      </form>
    </section>
  );
}
