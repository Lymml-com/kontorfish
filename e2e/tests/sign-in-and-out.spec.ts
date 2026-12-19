import { expect, Page, test } from '@playwright/test';
import { firstUser } from '../first-user';

// Every test starts signed out, so that signing out never ends the session the other tests share.
test.use({ storageState: { cookies: [], origins: [] } });

const wrongCredentials = /^The email address or password is wrong\./;

async function signIn(page: Page, { email, password }: typeof firstUser) {
  const button = page.getByRole('button', { name: 'Sign in' });
  // Enabled once the app runs in the browser.
  await expect(button).toBeEnabled();
  await page.getByLabel('Email address').fill(email);
  await page.getByLabel('Password').fill(password);
  await button.click();
}

const signedInUser = (page: Page) => page.getByTestId('signed-in-user');

test('a User signs in, stays signed in after reopening the browser, and signs out', async ({ page, browser }) => {
  await page.goto('/sign-in');
  await signIn(page, { ...firstUser, email: 'unknown@example.com' });
  await expect(page.getByRole('alert')).toHaveText(wrongCredentials);
  await signIn(page, { ...firstUser, password: 'wrong horse battery staple' });
  await expect(page.getByRole('alert')).toHaveText(wrongCredentials);

  await signIn(page, firstUser);
  await expect(signedInUser(page)).toHaveText(`Signed in as ${firstUser.email}`);

  // Closing a browser drops its session cookies, which are the ones without an expiry date.
  const cookies = (await page.context().cookies()).filter(({ expires }) => expires !== -1);
  const reopened = await browser.newContext({ storageState: { cookies, origins: [] } });
  const reopenedPage = await reopened.newPage();
  await reopenedPage.goto('/');
  await expect(signedInUser(reopenedPage)).toHaveText(`Signed in as ${firstUser.email}`);

  await reopenedPage.evaluate(() => Object.assign(window, { heldInMemory: 'data of the User' }));
  await reopenedPage.getByRole('button', { name: 'Sign out' }).click();
  await expect(reopenedPage).toHaveURL('/sign-in');
  await expect(reopenedPage.getByRole('heading', { name: 'Sign in' })).toBeVisible();
  expect(await reopenedPage.evaluate(() => 'heldInMemory' in window)).toBe(false);
  await reopenedPage.goBack();
  await expect(reopenedPage).toHaveURL('/sign-in');
  await expect(reopenedPage.getByRole('button', { name: 'Sign in' })).toBeEnabled();
  await expect(signedInUser(reopenedPage)).toHaveCount(0);

  // The other browser is still signed in, and the signed-out one can sign in again.
  await page.reload();
  await expect(signedInUser(page)).toBeVisible();
  await signIn(reopenedPage, firstUser);
  await expect(signedInUser(reopenedPage)).toBeVisible();
  await reopened.close();
});

test('the form says when the API cannot be reached', async ({ page }) => {
  await page.goto('/sign-in');
  await page.route('**/api/login*', (route) => route.abort());

  await signIn(page, firstUser);

  await expect(page.getByRole('alert')).toHaveText("Kontorfish couldn't be reached. Try again in a moment.");
});
