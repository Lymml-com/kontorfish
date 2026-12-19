import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { expect, test } from '@playwright/test';
import { firstUser } from '../first-user';

// Only the stack from compose.yml is this suite's to restart.
test.skip(!!process.env['BASE_URL'], 'needs the image stack from compose.yml');

test('a session survives restarting and recreating the container', async ({ page }) => {
  test.setTimeout(180_000);

  compose('restart', 'kontorfish');
  compose('up', '--detach', '--wait', '--no-deps', 'kontorfish');
  await page.goto('/sign-up');
  await expect(page.getByTestId('signed-in-user')).toHaveText(`Signed in as ${firstUser.email}`);

  // As an upgrade does: the old container and its files are gone, the database stays.
  compose('up', '--detach', '--wait', '--no-deps', '--force-recreate', 'kontorfish');
  await page.goto('/sign-up');
  await expect(page.getByTestId('signed-in-user')).toHaveText(`Signed in as ${firstUser.email}`);
});

function compose(...args: string[]): void {
  execFileSync('docker', ['compose', ...args], {
    cwd: fileURLToPath(new URL('..', import.meta.url)),
    stdio: 'inherit',
  });
}
