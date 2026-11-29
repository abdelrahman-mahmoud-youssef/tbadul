export const twoFactorPost = (path: 'enable' | 'verify-totp', body: object): Promise<Response> =>
  fetch(`/api/auth/two-factor/${path}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(15_000),
  });

export const fieldClass =
  'min-h-touch w-full rounded-lg border border-input bg-card px-3 text-start text-base text-foreground outline-none focus-visible:ring-3 focus-visible:ring-ring/50 aria-invalid:border-destructive';

export interface Enrolment {
  readonly totpURI: string;
  readonly backupCodes: readonly string[];
}

export interface CodeStepCopy {
  readonly scanTitle: string;
  readonly scanBody: string;
  readonly openApp: string;
  readonly secretLabel: string;
  readonly backupTitle: string;
  readonly backupBody: string;
  readonly codeLabel: string;
  readonly confirm: string;
  readonly confirming: string;
  readonly wrongCode: string;
  readonly failed: string;
}
