import { fieldClass as baseField } from '@/lib/field-class';

export const twoFactorPost = (path: 'enable' | 'verify-totp', body: object): Promise<Response> =>
  fetch(`/api/auth/two-factor/${path}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(15_000),
  });

export const fieldClass = `${baseField} text-start`;

export interface Enrolment {
  readonly totpURI: string;
  readonly backupCodes: readonly string[];
}

export interface CodeStepCopy {
  readonly scanTitle: string;
  readonly scanBody: string;
  readonly openApp: string;
  readonly qrLabel: string;
  readonly secretLabel: string;
  readonly copySecret: string;
  readonly copied: string;
  readonly backupTitle: string;
  readonly backupBody: string;
  readonly codeLabel: string;
  readonly confirm: string;
  readonly confirming: string;
  readonly wrongCode: string;
  readonly failed: string;
}
