import { expect, test } from '@playwright/test';

test('behind an HTTPS proxy, the browser reuses the data the page was rendered with', async ({ page, baseURL }) => {
  const origin = new URL(baseURL!);
  const requests: string[] = [];
  // Stands in for a reverse proxy that terminates TLS, forwards to the app over HTTP and keeps the Host.
  await page.route(`https://${origin.host}/**`, async (route) => {
    const request = route.request();
    requests.push(new URL(request.url()).pathname);
    const response = await route.fetch({
      url: request.url().replace('https:', 'http:'),
      headers: { ...(await request.allHeaders()), 'x-forwarded-proto': 'https' },
    });
    await route.fulfill({ response });
  });

  await page.goto(`https://${origin.host}/health`);
  await page.waitForLoadState('networkidle');

  await expect(page.getByTestId('health-status')).toHaveText('Healthy');
  expect(requests.some((path) => path.endsWith('.js'))).toBe(true);
  expect(requests).not.toContain('/api/health');
});
