import { expect, test } from '@playwright/test';

// compose.yml sets AllowedHosts to localhost; other stacks (BASE_URL) may allow every host.
test.skip(!!process.env['BASE_URL'], 'needs the image stack from compose.yml');

for (const path of ['/api/health', '/']) {
  test(`${path} rejects a Host outside AllowedHosts`, async ({ request }) => {
    const response = await request.get(path, {
      headers: { host: 'evil.example' },
    });

    expect(response.status()).toBe(400);
  });
}
