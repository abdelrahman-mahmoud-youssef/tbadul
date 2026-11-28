export interface Job {
  readonly id: string;
  readonly payload: unknown;
}

export interface EnqueueOptions {
  readonly startAfter?: number;
  readonly singletonKey?: string;
}

export interface JobQueue {
  enqueue(name: string, payload: unknown, options?: EnqueueOptions): Promise<string | undefined>;
  work(name: string, handler: (job: Job) => Promise<void>): Promise<void>;
  schedule(name: string, cron: string): Promise<void>;
}
