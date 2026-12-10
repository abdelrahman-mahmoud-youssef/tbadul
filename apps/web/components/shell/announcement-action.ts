'use server';

import { announcementIdParam } from '@engagement-exchange/contracts';
import { z } from 'zod';
import { serverRequest } from '@/lib/server-api';

export async function dismissAnnouncement(id: string): Promise<void> {
  await serverRequest(z.undefined(), `/announcement/${announcementIdParam.parse(id)}/dismiss`, {
    method: 'POST',
  });
}
