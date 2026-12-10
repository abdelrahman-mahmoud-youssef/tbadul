import { announcementResponse } from '@engagement-exchange/contracts';
import { getTranslations } from 'next-intl/server';
import { serverRequest } from '@/lib/server-api';
import { dismissAnnouncement } from './announcement-action';
import { AnnouncementBanner } from './announcement-banner';

export async function AnnouncementSlot() {
  const [t, { announcement }] = await Promise.all([
    getTranslations('shell.announcement'),
    serverRequest(announcementResponse, '/announcement'),
  ]);
  if (announcement === null) return null;
  return (
    <AnnouncementBanner
      announcement={announcement}
      copy={{ label: t('label'), dismiss: t('dismiss') }}
      onDismiss={dismissAnnouncement}
    />
  );
}
