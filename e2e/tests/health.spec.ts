import { expect, test } from '@playwright/test';

test.describe('health page without JavaScript', () => {
  // With JavaScript off, whatever the page shows came from the server-rendered HTML.
  test.use({ javaScriptEnabled: false });

  test('the server-rendered page shows a healthy installation', async ({ page }) => {
    await page.goto('/');

    await expect(page.getByTestId('health-status')).toHaveText('Healthy');
    await expect(page.getByTestId('api-reachable')).toHaveText('Reachable');
    await expect(page.getByTestId('database-reachable')).toHaveText('Reachable');
    await expect(page.getByTestId('migrations-applied')).toHaveText('Applied');
  });
});

test('the API health endpoint responds on the same origin', async ({ request }) => {
  const response = await request.get('/api/health');

  expect(response.status()).toBe(200);
  expect(await response.json()).toMatchObject({
    status: 'healthy',
    databaseReachable: true,
    migrationsApplied: true,
  });
});
