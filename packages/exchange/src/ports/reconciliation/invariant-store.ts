export const invariantIds = [
  'I-1',
  'I-2',
  'I-3',
  'I-4',
  'I-5',
  'I-6',
  'I-7',
  'I-8',
  'I-9',
  'I-10',
] as const;
export type InvariantId = (typeof invariantIds)[number];

export interface InvariantResult {
  readonly id: InvariantId;
  readonly violations: number;
  readonly sample: readonly string[];
}

export interface InvariantRun {
  readonly ok: boolean;
  readonly checks: readonly InvariantResult[];
}

export interface InvariantStore {
  check(): Promise<readonly InvariantResult[]>;
  record(at: number, run: InvariantRun): Promise<void>;
}
