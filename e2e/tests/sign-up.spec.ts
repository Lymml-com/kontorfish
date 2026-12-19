import { expect, test } from '@playwright/test';

test.describe('a signed-out visitor, once a User exists', () => {
  test.use({ storageState: { cookies: [], origins: [] } });

  test('finds the sign-in form instead of the sign-up form', async ({ page }) => {
    await page.goto('/sign-up');

    await expect(page.getByRole('heading', { name: 'Sign in' })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Sign up' })).toHaveCount(0);
  });

  test('cannot sign up through the API', async ({ request }) => {
    const response = await request.post('/api/register', {
      data: { email: 'second@example.com', password: 'correct horse battery staple' },
    });

    expect(response.status()).toBe(403);
  });
});
