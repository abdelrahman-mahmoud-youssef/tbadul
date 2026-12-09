import type { MoneyJson } from '@engagement-exchange/contracts';

const pounds = new Intl.NumberFormat('ar-u-nu-latn', {
  style: 'currency',
  currency: 'EGP',
  minimumFractionDigits: 2,
});

export const formatMinor = (minor: bigint): string => {
  const sign = minor < 0n ? '-' : '';
  const absolute = minor < 0n ? -minor : minor;
  const whole = absolute / 100n;
  const cents = (absolute % 100n).toString().padStart(2, '0');
  return pounds.format(Number(`${sign}${whole.toString()}.${cents}`));
};

export const poundsOf = (minor: bigint): string =>
  `${(minor / 100n).toString()}.${(minor % 100n).toString().padStart(2, '0')}`;

export const formatMoney = (money: MoneyJson): string => formatMinor(BigInt(money.amountMinor));

export const minorFromPounds = (input: string): bigint | undefined => {
  const match = /^(\d{1,12})(?:[.,](\d{1,2}))?$/.exec(input.trim());
  if (match === null) return undefined;
  return BigInt(match[1] ?? '0') * 100n + BigInt((match[2] ?? '').padEnd(2, '0'));
};

export const feeFor = (rewardMinor: bigint, feeRateBps: number, feeMinMinor: bigint): bigint => {
  const proportional = (rewardMinor * BigInt(feeRateBps) + 9_999n) / 10_000n;
  return proportional > feeMinMinor ? proportional : feeMinMinor;
};
