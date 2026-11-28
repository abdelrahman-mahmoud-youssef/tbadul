import type { Verifier } from '@engagement-exchange/verification';

export type ExchangeVerifier = Pick<Verifier, 'verifyPerformer' | 'verify'>;
