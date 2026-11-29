'use client';

import { lazy, Suspense, useState, useTransition, type SubmitEvent } from 'react';
import { Button } from '@/components/ui/button';
import { fieldClass, twoFactorPost, type CodeStepCopy, type Enrolment } from './two-factor-request';

const TwoFactorCodeStep = lazy(() => import('./two-factor-code-step'));

export interface TwoFactorEnrolCopy extends CodeStepCopy {
  readonly passwordLabel: string;
  readonly start: string;
  readonly starting: string;
  readonly wrongPassword: string;
}

export function TwoFactorEnrol({ copy }: { readonly copy: TwoFactorEnrolCopy }) {
  const [enrolment, setEnrolment] = useState<Enrolment | null>(null);
  const [failure, setFailure] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  if (enrolment !== null) {
    return (
      <Suspense>
        <TwoFactorCodeStep enrolment={enrolment} copy={copy} />
      </Suspense>
    );
  }

  const start = (event: SubmitEvent<HTMLFormElement>) => {
    event.preventDefault();
    const password = new FormData(event.currentTarget).get('password');
    startTransition(async () => {
      const reply = await twoFactorPost('enable', { password }).catch(() => undefined);
      if (reply?.ok !== true) {
        setFailure(reply === undefined || reply.status >= 500 ? copy.failed : copy.wrongPassword);
        return;
      }
      setEnrolment((await reply.json()) as Enrolment);
    });
  };

  return (
    <form onSubmit={start} className="flex flex-col gap-4">
      <div className="flex flex-col gap-2">
        <label htmlFor="two-factor-password" className="font-medium">
          {copy.passwordLabel}
        </label>
        <input
          id="two-factor-password"
          name="password"
          type="password"
          dir="ltr"
          required
          autoComplete="current-password"
          aria-invalid={failure !== null}
          className={fieldClass}
        />
      </div>
      <p role="alert" className="text-destructive empty:hidden">
        {failure ?? ''}
      </p>
      <Button type="submit" size="lg" disabled={pending}>
        {pending ? copy.starting : copy.start}
      </Button>
    </form>
  );
}
