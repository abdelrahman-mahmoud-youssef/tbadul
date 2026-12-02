import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { fileURLToPath } from 'node:url';
import { dockerReachable, startTestDatabase } from '@engagement-exchange/db/testing/database';

const port = 4791;
const deadlineMs = 90_000;
const main = fileURLToPath(new URL('../../dist/main.js', import.meta.url));
const workerProof = 'invariants hold';
const jobFailures = ['job runner did not start', 'invariants broken'];

const fail = (reason: string): never => {
  console.error(`boot check failed: ${reason}`);
  process.exit(1);
};

if (!(await dockerReachable())) fail('Docker is unreachable, so the server cannot be booted');

const database = await startTestDatabase();
const server = spawn(process.execPath, [main], {
  env: {
    PATH: process.env['PATH'],
    SYSTEMROOT: process.env['SYSTEMROOT'],
    NODE_ENV: 'production',
    DATABASE_URL: database.connectionString,
    BETTER_AUTH_SECRET: 'boot-check-secret-that-is-long-enough-to-pass',
    PUBLIC_WEB_ORIGIN: 'http://localhost:3000',
    CORS_ORIGINS: 'http://localhost:3000',
    API_PORT: String(port),
    API_HOST: '127.0.0.1',
    EXCHANGE_ENABLED: 'true',
  },
  stdio: ['ignore', 'pipe', 'pipe'],
});

let output = '';
const collect = (chunk: Buffer) => {
  output += chunk.toString();
};
server.stdout.on('data', collect);
server.stderr.on('data', collect);
const exited = once(server, 'exit');

const healthy = async (): Promise<boolean> => {
  try {
    const reply = await fetch(`http://127.0.0.1:${port}/api/health`, {
      signal: AbortSignal.timeout(2_000),
    });
    return reply.ok;
  } catch {
    return false;
  }
};

const pause = (ms: number) =>
  new Promise((resolve) => {
    setTimeout(resolve, ms);
  });

const watch = async (): Promise<string | undefined> => {
  const started = Date.now();
  let answered = false;
  while (Date.now() - started < deadlineMs) {
    if (server.exitCode !== null) return `the server exited with code ${server.exitCode}`;
    const failure = jobFailures.find((line) => output.includes(line));
    if (failure !== undefined) return `the server logged "${failure}"`;
    answered ||= await healthy();
    if (answered && output.includes(workerProof)) return undefined;
    await pause(500);
  }
  return answered ? `no "${workerProof}" log within the deadline` : 'health never answered';
};

const problem = await watch();
if (server.exitCode === null) server.kill('SIGTERM');
const stopped = await Promise.race([exited.then(() => true), pause(15_000).then(() => false)]);
if (!stopped) server.kill('SIGKILL');
await database.stop();

if (problem !== undefined) {
  console.error(output.slice(-4_000));
  fail(problem);
}
if (!stopped) fail('the server did not stop on SIGTERM');
console.info('boot check passed: health answered, a worker ran, the server stopped on SIGTERM');
