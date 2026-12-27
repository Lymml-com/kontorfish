import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { expect, test } from '@playwright/test';

// Only the stack from compose.yml has a container to look into.
test.skip(!!process.env['BASE_URL'], 'needs the image stack from compose.yml');

const inApp = (...command: string[]) => composeExec('kontorfish', ...command);
const inDatabase = (sql: string) =>
  composeExec('postgres', 'psql', '-U', 'kontorfish', '-d', 'kontorfish', '-v', 'ON_ERROR_STOP=1', '-c', sql);

const dayFromToday = (days: number) => new Date(Date.now() + days * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);

test('the worker adds what it missed, and the health check fails while it is stopped', async ({ request }) => {
  const account = await request.post('/api/accounts', { data: { name: 'Worker', type: 'checking', currency: 'EUR' } });
  expect(account.status()).toBe(201);
  const accountPath = `/api/accounts/${(await account.json()).id}`;
  const rule = await request.post(`${accountPath}/recurring-transactions`, {
    data: {
      amount: -1_000,
      title: 'Missed',
      intervalCount: 1,
      intervalUnit: 'weeks',
      firstDate: dayFromToday(7),
      timeZone: 'Etc/UTC',
    },
  });
  expect(rule.status()).toBe(201);
  inApp('node', '/app/healthcheck.mjs');

  inApp('/command/s6-svc', '-wD', '-d', '/run/service/worker');
  try {
    expect(() => inApp('node', '/app/healthcheck.mjs')).toThrow(/worker: not running/);
    // No endpoint accepts a first date in the past.
    inDatabase(
      `UPDATE "RecurringTransactions" SET "NextDate" = '${dayFromToday(-7)}' WHERE "Id" = '${(await rule.json()).id}'`,
    );
  } finally {
    inApp('/command/s6-svc', '-u', '/run/service/worker');
  }

  // It checks directly after starting.
  await expect
    .poll(
      async () => {
        const { transactions } = await (await request.get(`${accountPath}/transactions`)).json();
        return transactions.map(({ date }: { date: string }) => date);
      },
      { timeout: 30_000 },
    )
    .toEqual([dayFromToday(0), dayFromToday(-7)]);
  await expect(() => inApp('node', '/app/healthcheck.mjs')).toPass({ timeout: 30_000 });
});

/** Throws with what the command wrote to stderr if it fails. */
function composeExec(service: string, ...command: string[]): string {
  return execFileSync('docker', ['compose', 'exec', '-T', service, ...command], {
    cwd: fileURLToPath(new URL('..', import.meta.url)),
    encoding: 'utf8',
    stdio: 'pipe',
  });
}
