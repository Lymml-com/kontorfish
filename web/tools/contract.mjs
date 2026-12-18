// Regenerates the API contract (ADR 0007, ADR 0008): builds the API, which writes its OpenAPI
// document to openapi/, then runs Orval (one client per domain) and Prettier over the clients.
// `node tools/contract.mjs check` also fails if the result differs from what is committed.
import { execFileSync } from 'node:child_process';
import { globSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const web = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const api = resolve(web, '../backend/Kontorfish.Api/Kontorfish.Api.csproj');

const run = (command, args) =>
  execFileSync(command, args, {
    cwd: web,
    stdio: 'inherit',
    shell: process.platform === 'win32',
  });

run('dotnet', ['build', api, '--nologo', '-v', 'quiet']);
run('npx', ['orval', '--config', 'orval.config.ts']);
// Every domain's client, including one Orval just created.
const clients = globSync('libs/*/api-client/src/lib/generated', { cwd: web });
run('npx', ['prettier', '--write', '--log-level', 'warn', ...clients]);

if (process.argv[2] === 'check') {
  const generated = ['openapi', 'libs/*/api-client/src/lib/generated/*'];
  const changes = execFileSync(
    'git',
    ['status', '--porcelain', '--', ...generated],
    { cwd: web, encoding: 'utf8' },
  );
  if (changes.trim()) {
    run('git', ['--no-pager', 'diff', '--stat', '--', ...generated]);
    console.error(
      `\nThe committed API contract is stale:\n${changes}\nRun \`npm run contract:generate\` in web/ and commit the result.`,
    );
    process.exit(1);
  }
  console.log('The committed API contract is up to date.');
}
