import { expect, test } from '@playwright/test';
import { firstUser, firstUserSession } from '../first-user';

test('the first sign-up creates a User and signs them in', async ({ page, request }) => {
  const { userExists } = await (await request.get('/api/users/exists')).json();
  expect(userExists, 'sign-up works once per database, so this suite needs an empty one').toBe(false);

  await page.goto('/sign-up');
  await page.getByLabel('Email address').fill(firstUser.email);
  await page.getByLabel('Password').fill('too short');
  await page.getByRole('button', { name: 'Sign up' }).click();
  await expect(page.getByRole('alert')).toHaveText('Passwords must be at least 15 characters.');

  await page.getByLabel('Password').fill(firstUser.password);
  await page.getByRole('button', { name: 'Sign up' }).click();
  await expect(page.getByTestId('signed-in-user')).toHaveText(`Signed in as ${firstUser.email}`);

  await page.reload();
  await expect(page.getByTestId('signed-in-user')).toHaveText(`Signed in as ${firstUser.email}`);

  await page.context().storageState({ path: firstUserSession });
});
