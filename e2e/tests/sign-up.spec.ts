import { expect, test } from '@playwright/test';

test.describe('a signed-out visitor, once a User exists', () => {
  test.use({ storageState: { cookies: [], origins: [] } });

  test('finds sign-up closed', async ({ page }) => {
    await page.goto('/sign-up');

    await expect(page.getByText('Sign-up is closed')).toBeVisible();
    await expect(page.getByLabel('Password')).toHaveCount(0);
  });

  test('cannot sign up through the API', async ({ request }) => {
    const response = await request.post('/api/register', {
      data: { email: 'second@example.com', password: 'correct horse battery staple' },
    });

    expect(response.status()).toBe(403);
  });
});
