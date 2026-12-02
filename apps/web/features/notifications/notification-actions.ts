'use server';

import { unreadNotifications } from '@engagement-exchange/contracts';
import { refresh } from 'next/cache';
import { formText } from '@/lib/form-text';
import { serverRequest } from '@/lib/server-api';

export async function markNotificationRead(form: FormData): Promise<void> {
  const id = encodeURIComponent(formText(form, 'id'));
  await serverRequest(unreadNotifications, `/notifications/${id}/read`, { method: 'POST' });
  refresh();
}

export async function markAllNotificationsRead(): Promise<void> {
  await serverRequest(unreadNotifications, '/notifications/read-all', { method: 'POST' });
  refresh();
}
