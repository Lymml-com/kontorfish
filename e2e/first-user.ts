import { fileURLToPath } from 'node:url';
import { expect, Page } from '@playwright/test';

/** The User that tests/first-sign-up.setup.ts creates. */
export const firstUser = {
  email: 'first@example.com',
  password: 'correct horse battery staple',
};

/** Their session, saved for the tests that run afterwards. */
export const firstUserSession = fileURLToPath(new URL('.auth/first-user.json', import.meta.url));

/** Fills in and submits the sign-in form that the page shows. */
export async function signIn(page: Page, { email, password } = firstUser): Promise<void> {
  const button = page.getByRole('button', { name: 'Sign in' });
  // Enabled once the app runs in the browser.
  await expect(button).toBeEnabled();
  await page.getByLabel('Email address').fill(email);
  await page.getByLabel('Password').fill(password);
  await button.click();
}

/** Says who is signed in; missing while nobody is. */
export const signedInUser = (page: Page) => page.getByTestId('signed-in-user');
