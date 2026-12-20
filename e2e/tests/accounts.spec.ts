import { expect, Page, test } from '@playwright/test';

/** The row of the Account with this name on the overview. */
const account = (page: Page, name: string) =>
  page.getByRole('row').filter({ has: page.getByRole('rowheader', { name, exact: true }) });

async function createAccount(page: Page, name: string, type: string): Promise<void> {
  const button = page.getByRole('button', { name: 'Create Account' });
  // Enabled once the app runs in the browser.
  await expect(button).toBeEnabled();
  await page.getByLabel('Name').fill(name);
  await page.getByLabel('Type').selectOption(type);
  await button.click();
}

test('a User creates an Account and finds it on the overview', async ({ page, browser }) => {
  // Loaded before saving, so the overview has to fetch the new Account.
  await page.goto('/');
  await page.getByRole('link', { name: /^Create (an|your first) Account$/ }).click();
  await expect(page).toHaveURL('/accounts/new');

  await createAccount(page, '   ', 'Credit card');
  await expect(page.getByRole('alert')).toHaveText('Enter a name.');
  await expect(page.getByLabel('Type')).toHaveValue('creditCard');

  await createAccount(page, '  Visa ', 'Credit card');
  await expect(page).toHaveURL('/');
  await expect(account(page, 'Visa')).toContainText('Credit card');

  // With JavaScript off, whatever the page shows came from the server-rendered HTML.
  const withoutJavaScript = await browser.newContext({
    javaScriptEnabled: false,
    storageState: await page.context().storageState(),
  });
  const rendered = await withoutJavaScript.newPage();
  await rendered.goto('/');
  await expect(account(rendered, 'Visa')).toContainText('Credit card');
  await rendered.getByRole('link', { name: 'Create an Account' }).click();
  await expect(rendered).toHaveURL('/accounts/new');
  await withoutJavaScript.close();
});

test('the overview reuses the Accounts the page was rendered with', async ({ page }) => {
  const requests: string[] = [];
  page.on('request', (request) => requests.push(new URL(request.url()).pathname));

  await page.goto('/');
  await page.waitForLoadState('networkidle');

  await expect(page.getByRole('heading', { name: 'Accounts' })).toBeVisible();
  expect(requests).not.toContain('/api/accounts');
});

test('a User is told when an Account cannot be saved', async ({ page }) => {
  await page.goto('/accounts/new');
  await page.route('**/api/accounts', (route) => route.abort());

  await createAccount(page, 'Never saved', 'Cash');

  await expect(page.getByRole('alert')).toHaveText(
    "Your Account couldn't be saved. Check your connection and try again.",
  );
  await expect(page).toHaveURL('/accounts/new');
  await expect(page.getByLabel('Name')).toHaveValue('Never saved');
});

test('a User is told when the Accounts cannot be loaded, and can try again', async ({ page }) => {
  await page.goto('/no/such/page');
  await page.route('**/api/accounts', (route) => route.abort());
  await page.getByRole('link', { name: 'Go to the start page' }).click();
  await expect(page.getByRole('alert')).toHaveText("Your Accounts couldn't be loaded.");

  await page.unroute('**/api/accounts');
  await page.getByRole('button', { name: 'Try again' }).click();

  await expect(page.getByRole('link', { name: /^Create (an|your first) Account$/ })).toBeVisible();
});
