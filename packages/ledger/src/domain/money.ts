export const currencies = ['EGP'] as const;

export type Currency = (typeof currencies)[number];

export interface Money {
  readonly minor: bigint;
  readonly currency: Currency;
}

const maxDigits = 18;

export const parseMinor = (digits: string): bigint | undefined =>
  new RegExp(`^\\d{1,${String(maxDigits)}}$`).test(digits) ? BigInt(digits) : undefined;

export const money = (minor: bigint, currency: Currency): Money => ({ minor, currency });
