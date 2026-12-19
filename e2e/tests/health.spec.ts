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

test("the page's script is served from the browser build", async ({ page, request }) => {
  await page.goto('/');
  const script = await page.locator('script[type=module][src]').first().getAttribute('src');

  const response = await request.get(`/${script}`);

  expect(response.status()).toBe(200);
  expect(response.headers()['content-type']).toContain('javascript');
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

test('the API reports the version the image was built with', async ({ request }) => {
  // CI sets it to artifacts/version (build/artifacts.sh) or, on a release, the version from the tag.
  const expected = process.env['KONTORFISH_EXPECTED_VERSION'];
  test.skip(!expected, 'KONTORFISH_EXPECTED_VERSION is not set');

  const { version } = await (await request.get('/api/health')).json();

  // The informational version: the SemVer version, then `+` and the commit SHA.
  expect(version).toMatch(/^[^+]+\+[0-9a-f]+$/);
  expect(version.split('+')[0]).toBe(expected);
});
