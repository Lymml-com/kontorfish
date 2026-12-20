import { Browser, expect, Page, test } from '@playwright/test';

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

/** With JavaScript off, whatever the page shows came from the server-rendered HTML. */
async function openWithoutJavaScript(browser: Browser, page: Page): Promise<Page> {
  const context = await browser.newContext({
    javaScriptEnabled: false,
    storageState: await page.context().storageState(),
  });
  return context.newPage();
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

  const rendered = await openWithoutJavaScript(browser, page);
  await rendered.goto('/');
  await expect(account(rendered, 'Visa')).toContainText('Credit card');
  await rendered.getByRole('link', { name: 'Create an Account' }).click();
  await expect(rendered).toHaveURL('/accounts/new');
  await rendered.context().close();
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

test('a User renames an Account and changes its type', async ({ page, browser }) => {
  await page.goto('/accounts/new');
  await createAccount(page, 'Walet', 'Checking');
  await account(page, 'Walet').getByRole('link').click();
  await expect(page).toHaveURL(/\/accounts\/[^/]+\/edit$/);
  const editUrl = page.url();
  const save = page.getByRole('button', { name: 'Save' });
  await expect(page.getByLabel('Name')).toHaveValue('Walet');
  await expect(page.getByLabel('Currency')).toBeDisabled();

  await page.getByLabel('Name').fill(' ');
  await save.click();
  await expect(page.getByRole('alert')).toHaveText('Enter a name.');

  await page.getByLabel('Name').fill('Wallet');
  await page.getByLabel('Type').selectOption('Cash');
  await save.click();
  await expect(page).toHaveURL('/');
  await expect(account(page, 'Wallet')).toContainText('Cash');
  await expect(account(page, 'Walet')).toHaveCount(0);

  await account(page, 'Wallet').getByRole('link').click();
  await expect(page.getByLabel('Name')).toHaveValue('Wallet');

  const rendered = await openWithoutJavaScript(browser, page);
  await rendered.goto(editUrl);
  await expect(rendered.getByLabel('Name')).toHaveValue('Wallet');
  await expect(rendered.getByLabel('Type')).toHaveValue('cash');
  await rendered.context().close();

  // Opened directly, the form takes over what the server rendered.
  await page.goto(editUrl);
  await expect(save).toBeEnabled();
  await expect(page.getByLabel('Name')).toHaveValue('Wallet');
  await expect(page.getByLabel('Type')).toHaveValue('cash');
});

test('a User is told that an Account does not exist', async ({ page, browser }) => {
  const rendered = await openWithoutJavaScript(browser, page);

  for (const id of [crypto.randomUUID(), 'not-an-id']) {
    const response = await rendered.goto(`/accounts/${id}/edit`);
    expect(response?.status()).toBe(404);
    await expect(rendered.getByRole('heading', { name: 'Account not found' })).toBeVisible();

    await page.goto(`/accounts/${id}/edit`);
    await page.waitForLoadState('networkidle');
    await expect(page.getByRole('heading', { name: 'Account not found' })).toBeVisible();
  }
  await rendered.context().close();
});
