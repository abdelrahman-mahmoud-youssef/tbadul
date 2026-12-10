'use client';

import { useRouter } from 'next/navigation';
import { useState, useTransition, type SubmitEvent } from 'react';
import { Copy, Smartphone } from 'lucide-react';
import { Button, buttonVariants } from '@/components/ui/button';
import { QrCode } from './qr-code';
import { fieldClass, twoFactorPost, type CodeStepCopy, type Enrolment } from './two-factor-request';

interface CodeStepProps {
  readonly enrolment: Enrolment;
  readonly copy: CodeStepCopy;
}

export default function TwoFactorCodeStep({ enrolment, copy }: CodeStepProps) {
  const router = useRouter();
  const [failure, setFailure] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const [copied, setCopied] = useState(false);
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
        <div className="flex flex-col items-center gap-4 rounded-2xl border border-border p-4 sm:flex-row sm:items-start">
          <QrCode value={enrolment.totpURI} label={copy.qrLabel} />
          <div className="flex w-full flex-col gap-3">
            <a href={enrolment.totpURI} className={buttonVariants({ size: 'lg' })}>
              <Smartphone aria-hidden="true" />
              {copy.openApp}
            </a>
            <p className="flex flex-col gap-1">
              <span className="text-sm text-muted-foreground">{copy.secretLabel}</span>
              <code dir="ltr" className="font-mono text-lg break-all">
                {secret}
              </code>
            </p>
            <Button
              type="button"
              variant="outline"
              onClick={() => {
                void navigator.clipboard.writeText(secret).then(() => {
                  setCopied(true);
                });
              }}
            >
              <Copy aria-hidden="true" />
              {copied ? copy.copied : copy.copySecret}
            </Button>
          </div>
        </div>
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
