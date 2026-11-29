'use client';

import { useRouter } from 'next/navigation';
import { useState, useTransition, type SubmitEvent } from 'react';
import { Button } from '@/components/ui/button';
import { fieldClass, twoFactorPost, type CodeStepCopy, type Enrolment } from './two-factor-request';

interface CodeStepProps {
  readonly enrolment: Enrolment;
  readonly copy: CodeStepCopy;
}

export default function TwoFactorCodeStep({ enrolment, copy }: CodeStepProps) {
  const router = useRouter();
  const [failure, setFailure] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const secret = new URL(enrolment.totpURI).searchParams.get('secret') ?? '';

  const confirm = (event: SubmitEvent<HTMLFormElement>) => {
    event.preventDefault();
    const code = new FormData(event.currentTarget).get('code');
    startTransition(async () => {
      const reply = await twoFactorPost('verify-totp', { code }).catch(() => undefined);
      if (reply?.ok !== true) {
        setFailure(reply === undefined ? copy.failed : copy.wrongCode);
        return;
      }
      router.refresh();
    });
  };

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-col gap-2">
        <h2 className="text-lg font-bold">{copy.scanTitle}</h2>
        <p className="text-muted-foreground">{copy.scanBody}</p>
        <a href={enrolment.totpURI} className="self-start text-primary underline">
          {copy.openApp}
        </a>
        <p>
          {copy.secretLabel}:{' '}
          <code dir="ltr" className="font-mono break-all">
            {secret}
          </code>
        </p>
      </div>
      <div className="flex flex-col gap-2">
        <h2 className="text-lg font-bold">{copy.backupTitle}</h2>
        <p className="text-muted-foreground">{copy.backupBody}</p>
        <ul dir="ltr" className="grid grid-cols-2 gap-1 font-mono">
          {enrolment.backupCodes.map((backup) => (
            <li key={backup}>{backup}</li>
          ))}
        </ul>
      </div>
      <form onSubmit={confirm} className="flex flex-col gap-4">
        <div className="flex flex-col gap-2">
          <label htmlFor="two-factor-code" className="font-medium">
            {copy.codeLabel}
          </label>
          <input
            id="two-factor-code"
            name="code"
            inputMode="numeric"
            autoComplete="one-time-code"
            dir="ltr"
            required
            pattern="[0-9]{6}"
            maxLength={6}
            aria-invalid={failure !== null}
            className={fieldClass}
          />
        </div>
        <p role="alert" className="text-destructive empty:hidden">
          {failure ?? ''}
        </p>
        <Button type="submit" size="lg" disabled={pending}>
          {pending ? copy.confirming : copy.confirm}
        </Button>
      </form>
    </div>
  );
}
