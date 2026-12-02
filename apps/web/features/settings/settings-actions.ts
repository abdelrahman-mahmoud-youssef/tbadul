'use server';

import { redirect } from 'next/navigation';
import { localizedPath } from '@/i18n/paths';
import { actionLocale } from '@/lib/action-locale';
import { authCall } from '@/lib/auth-call';
import { formText } from '@/lib/form-text';

const back = async (query: string): Promise<never> =>
  redirect(localizedPath(`/settings?${query}`, await actionLocale()));

export async function renameUser(form: FormData): Promise<never> {
  const name = formText(form, 'name').trim();
  if (name.length === 0 || name.length > 80) return back('error=name');
  const reply = await authCall('/update-user', { name });
  return back(reply.ok ? 'done=name' : 'error=name');
}

export async function changePassword(form: FormData): Promise<never> {
  const newPassword = formText(form, 'newPassword');
  if (newPassword.length < 8 || newPassword !== formText(form, 'confirmPassword')) {
    return back('error=mismatch');
  }
  const reply = await authCall('/change-password', {
    currentPassword: formText(form, 'currentPassword'),
    newPassword,
    revokeOtherSessions: false,
  });
  return back(reply.ok ? 'done=password' : 'error=password');
}

export async function signOutElsewhere(): Promise<never> {
  const reply = await authCall('/revoke-other-sessions', {});
  return back(reply.ok ? 'done=sessions' : 'error=sessions');
}
