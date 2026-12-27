// Container health check: the API's own health and an SSR page, both through the API's port, and the worker.
import { execFileSync } from 'node:child_process';
import { statSync } from 'node:fs';

const port = (process.env.ASPNETCORE_HTTP_PORTS ?? '8080').split(';')[0];
const base = `http://127.0.0.1:${port}`;
// The worker checks every minute, so it has missed several checks by then.
const maxHeartbeatAgeSeconds = 5 * 60;

async function checkPage(path) {
  const response = await fetch(base + path, { signal: AbortSignal.timeout(4000) });
  if (!response.ok) {
    throw new Error(`HTTP ${response.status}`);
  }
}

// The process has to run, and a check has to have worked recently: it can also hang, fail or restart again and again.
// A check still works if only recurring transactions are broken, but not if no transaction can be created at all.
function checkWorker() {
  const isUp = execFileSync('/command/s6-svstat', ['-o', 'up', '/run/service/worker'], { encoding: 'utf8' }).trim();
  if (isUp !== 'true') {
    throw new Error('not running');
  }
  const heartbeat = statSync(process.env.Kontorfish__WorkerHeartbeatFile, { throwIfNoEntry: false });
  if (!heartbeat) {
    throw new Error('no check has succeeded since it started');
  }
  const age = Math.round((Date.now() - heartbeat.mtimeMs) / 1000);
  if (age > maxHeartbeatAgeSeconds) {
    throw new Error(`the last successful check was ${age} seconds ago`);
  }
}

const checks = {
  '/api/health': () => checkPage('/api/health'),
  '/': () => checkPage('/'),
  worker: checkWorker,
};

for (const [name, check] of Object.entries(checks)) {
  try {
    await check();
  } catch (error) {
    console.error(`${name}: ${error.message}`);
    process.exit(1);
  }
}
