import { expect, test } from '@playwright/test';
import { firstUser, signedInUser, signIn } from '../first-user';

test.describe('a signed-out visitor', () => {
  test.use({ storageState: { cookies: [], origins: [] } });

  for (const path of ['/?from=bookmark', '/health', '/accounts/new', '/no/such/page?tab=all']) {
    test(`is redirected from ${path} to sign-in and returns there afterwards`, async ({ page }) => {
      await page.goto(path);
      await expect(page).toHaveURL(`/sign-in?returnTo=${encodeURIComponent(path)}`);
      await expect(page.getByRole('heading', { name: 'Sign in' })).toBeVisible();

      await signIn(page);

      await expect(page).toHaveURL(path);
      await expect(signedInUser(page)).toHaveText(`Signed in as ${firstUser.email}`);
    });
  }

  for (const returnTo of ['https://evil.example/', '//evil.example/', '/\\evil.example/', '/(//evil.example)']) {
    test(`is not led to ${returnTo} after signing in`, async ({ page }) => {
      await page.goto(`/sign-in?returnTo=${encodeURIComponent(returnTo)}`);

      await signIn(page);

      await expect(page).toHaveURL('/');
      await expect(signedInUser(page)).toBeVisible();
    });
  }

  test('keeps what they typed before the app runs in the browser', async ({ page }) => {
    let loadScripts = () => {};
    const scriptsMayLoad = new Promise<void>((resolve) => (loadScripts = resolve));
    await page.route('**/*.js', async (route) => {
      await scriptsMayLoad;
      await route.continue();
    });
    await page.goto('/sign-in', { waitUntil: 'commit' });
    await page.getByLabel('Email address').fill('typed@example.com');
    await expect(page.getByRole('button', { name: 'Sign in' })).toBeDisabled();

    loadScripts();

    await expect(page.getByRole('button', { name: 'Sign in' })).toBeEnabled();
    await expect(page.getByLabel('Email address')).toHaveValue('typed@example.com');
  });

  test('who signed out in another tab is led to sign-in at the next navigation, and back afterwards', async ({ page, context }) => {
    await page.goto('/sign-in?returnTo=%2Fno%2Fsuch%2Fpage');
    await signIn(page);
    await page.getByRole('link', { name: 'Go to the start page' }).click();
    await expect(page.getByRole('heading', { name: 'Accounts' })).toBeVisible();
    const otherTab = await context.newPage();
    await otherTab.goto('/');
    await otherTab.getByRole('button', { name: 'Sign out' }).click();
    await expect(otherTab).toHaveURL('/sign-in');

    await page.goBack();

    await expect(page).toHaveURL('/sign-in?returnTo=%2Fno%2Fsuch%2Fpage');
    await signIn(page);
    await expect(page).toHaveURL('/no/such/page');
    await expect(signedInUser(page)).toBeVisible();
  });

  test('is not shown what is rendered for a User at the same time', async ({ request, browser }) => {
    const signIn = await request.post('/api/login?useCookies=true', { data: firstUser });
    expect(signIn.ok()).toBe(true);
    const stranger = await browser.newContext({ storageState: { cookies: [], origins: [] } });

    const pages = await Promise.all(
      Array.from({ length: 20 }, async (_, i) => {
        const isUser = i % 2 === 0;
        const response = await (isUser ? request : stranger.request).get('/', { maxRedirects: 0 });
        return { isUser, status: response.status(), headers: response.headers(), body: await response.text() };
      }),
    );

    for (const { isUser, status, headers, body } of pages) {
      expect(status).toBe(isUser ? 200 : 302);
      expect(body.includes(firstUser.email)).toBe(isUser);
      expect(headers['cache-control']).toBe('no-store');
      expect(headers['set-cookie']).toBeUndefined();
    }
    await stranger.close();
  });
});

test('a User never sees the sign-in form while a page loads', async ({ page }) => {
  await page.addInitScript(() => {
    const seen = ((window as unknown as { seen: string[] }).seen = []) as string[];
    new MutationObserver(() => {
      for (const heading of document.querySelectorAll('h2')) seen.push(heading.textContent ?? '');
    }).observe(document, { childList: true, subtree: true });
  });

  await page.goto('/');
  await page.waitForLoadState('networkidle');

  await expect(signedInUser(page)).toBeVisible();
  expect(await page.evaluate(() => (window as unknown as { seen: string[] }).seen)).not.toContain('Sign in');
});

test.describe('a User without JavaScript', () => {
  // With JavaScript off, whatever the page shows came from the server-rendered HTML.
  test.use({ javaScriptEnabled: false });

  test('gets pages rendered as signed in', async ({ page }) => {
    await page.goto('/');

    await expect(page).toHaveURL('/');
    await expect(signedInUser(page)).toHaveText(`Signed in as ${firstUser.email}`);
  });

  test('is led from the sign-in form to the page they opened', async ({ page }) => {
    await page.goto('/sign-in?returnTo=%2F%3Ffrom%3Dbookmark');

    await expect(page).toHaveURL('/?from=bookmark');
  });

  test('is redirected to the page they opened even if it does not exist', async ({ page }) => {
    await page.goto('/sign-in?returnTo=%2Fno%2Fsuch%2Fpage');

    await expect(page).toHaveURL('/no/such/page');
    await expect(page.getByRole('heading', { name: 'Page not found' })).toBeVisible();
  });

  test('is not redirected to another site by the server', async ({ request }) => {
    for (const returnTo of ['https://evil.example/', '//evil.example/', '/(//evil.example)', '/.//evil.example/']) {
      const response = await request.get(`/sign-in?returnTo=${encodeURIComponent(returnTo)}`, { maxRedirects: 0 });

      expect(response.status()).toBe(302);
      expect(response.headers()['location']).toBe('/');
    }
  });

  test('is told that a page does not exist', async ({ page }) => {
    const response = await page.goto('/no/such/page');

    expect(response?.status()).toBe(404);
    await expect(page.getByRole('heading', { name: 'Page not found' })).toBeVisible();
    await expect(signedInUser(page)).toBeVisible();
  });
});
