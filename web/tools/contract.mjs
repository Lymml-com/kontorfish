// Regenerates the API contract (ADR 0007): builds the API, which writes its OpenAPI document to
// libs/api-client/openapi, then runs Orval and Prettier over the generated client.
// `node tools/contract.mjs check` also fails if the result differs from what is committed.
import { execFileSync } from 'node:child_process';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const web = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const api = resolve(web, '../backend/Kontorfish.Api/Kontorfish.Api.csproj');
const generated = [
  'libs/api-client/openapi',
  'libs/api-client/src/lib/generated',
];

const run = (command, args) =>
  execFileSync(command, args, {
    cwd: web,
    stdio: 'inherit',
    shell: process.platform === 'win32',
  });

run('dotnet', ['build', api, '--nologo', '-v', 'quiet']);
run('npx', ['orval', '--config', 'libs/api-client/orval.config.ts']);
run('npx', [
  'prettier',
  '--write',
  '--log-level',
  'warn',
  'libs/api-client/src/lib/generated',
]);

if (process.argv[2] === 'check') {
  const changes = execFileSync(
    'git',
    ['status', '--porcelain', '--', ...generated],
    {
      cwd: web,
      encoding: 'utf8',
    },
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
