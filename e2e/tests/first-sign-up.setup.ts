import { expect, test } from '@playwright/test';
import { firstUser, firstUserSession, signedInUser } from '../first-user';

test('the first sign-up creates a User and signs them in', async ({ page, request }) => {
  const { userExists } = await (await request.get('/api/users/exists')).json();
  expect(userExists, 'sign-up works once per database, so this suite needs an empty one').toBe(false);

  // What the container's health check does: it follows the redirect.
  const healthCheck = await request.get('/');
  expect(healthCheck.status()).toBe(200);
  expect(new URL(healthCheck.url()).pathname).toBe('/sign-up');

  await page.goto('/?from=bookmark');
  await expect(page).toHaveURL('/sign-up?returnTo=%2F%3Ffrom%3Dbookmark');
  await page.getByLabel('Email address').fill(firstUser.email);
  await page.getByLabel('Password').fill('too short');
  await page.getByRole('button', { name: 'Sign up' }).click();
  await expect(page.getByRole('alert')).toHaveText('The password needs at least 15 characters.');

  await page.getByLabel('Password').fill(firstUser.password);
  await page.getByRole('button', { name: 'Sign up' }).click();
  await expect(signedInUser(page)).toHaveText(`Signed in as ${firstUser.email}`);

  await expect(page).toHaveURL('/?from=bookmark');
  // Only here is it certain that no other test has created an Account.
  await expect(page.getByText("You don't have any Accounts yet.")).toBeVisible();
  await expect(page.getByRole('link', { name: 'Create your first Account' })).toBeVisible();

  await page.reload();
  await expect(signedInUser(page)).toHaveText(`Signed in as ${firstUser.email}`);

  await page.context().storageState({ path: firstUserSession });
});
