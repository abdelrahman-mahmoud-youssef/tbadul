import { KeyRound } from 'lucide-react';
import { getTranslations } from 'next-intl/server';
import type { z } from 'zod';
import { EmptyState } from '@/components/states/empty-state';
import { buttonVariants } from '@/components/ui/button';
import { LocaleLink } from '@/i18n/locale-link';
import { ApiRequestError } from '@/lib/api-error';
import { serverRequest } from '@/lib/server-api';

export type AdminRead<T> = { readonly ok: true; readonly value: T } | { readonly ok: false };

export const adminRead = async <T,>(
  schema: z.ZodType<T>,
  path: `/${string}`,
): Promise<AdminRead<T>> => {
  try {
    return { ok: true, value: await serverRequest(schema, path) };
  } catch (error) {
    if (error instanceof ApiRequestError && error.error.code === 'two_factor_required') {
      return { ok: false };
    }
    throw error;
  }
};

export async function TwoFactorRequired() {
  const t = await getTranslations('twoFactor');
  return (
    <EmptyState
      icon={<KeyRound aria-hidden="true" />}
      title={t('requiredTitle')}
      body={t('requiredBody')}
      action={
        <LocaleLink href="/security" className={buttonVariants({ size: 'lg' })}>
          {t('requiredAction')}
        </LocaleLink>
      }
    />
  );
}

export const fieldClass =
  'min-h-touch w-full rounded-lg border border-input bg-card px-3 text-base text-foreground outline-none focus-visible:ring-3 focus-visible:ring-ring/50 aria-invalid:border-destructive';
