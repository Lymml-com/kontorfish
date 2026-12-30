import { expect, Page, test } from '@playwright/test';

/** Creates an Account in euros through the API and returns its page's address. */
async function createAccount(page: Page, name: string, startingBalance = 0): Promise<string> {
  const response = await page.request.post('/api/accounts', {
    data: {
      name,
      type: 'checking',
      currency: 'EUR',
      startingBalance: { amount: startingBalance, timeZone: 'UTC' },
    },
  });
  expect(response.status()).toBe(201);
  return `/accounts/${(await response.json()).id}`;
}

/** Fills in and submits the form that the page shows, in the Account it shows unless one is given. */
async function record(page: Page, amount: string, title: string, account?: string): Promise<void> {
  const button = page.getByRole('button', { name: 'Save' });
  // Enabled once the app runs in the browser.
  await expect(button).toBeEnabled();
  if (account) await page.getByLabel('Account').selectOption({ label: account });
  await page.getByLabel('Amount', { exact: true }).fill(amount);
  await page.getByLabel('Title').fill(title);
  await button.click();
}

const balance = (page: Page) => page.getByRole('definition');
const overviewRow = (page: Page, name: string) =>
  page.getByRole('row').filter({ has: page.getByRole('rowheader', { name, exact: true }) });

test('a User records a transaction from the overview in the Account they choose', async ({ page }) => {
  await createAccount(page, 'Overview checking', 10000);
  const card = await createAccount(page, 'Overview card');

  await page.goto('/');
  await page.getByRole('link', { name: 'Record a transaction' }).click();
  await expect(page).toHaveURL('/transactions/new');
  await record(page, '12.50', 'Lunch', 'Overview card');

  await expect(page).toHaveURL('/');
  await expect(overviewRow(page, 'Overview card')).toContainText(/-€\s12\.50/);
  await expect(overviewRow(page, 'Overview checking')).toContainText(/€\s100\.00/);
  await page.goto(card);
  await expect(page.getByRole('table')).toContainText('Lunch');
});

test('a User moves a transaction to another Account and both balances follow', async ({ page, browser }) => {
  const from = await createAccount(page, 'Moved from', 10000);
  const to = await createAccount(page, 'Moved to', 5000);

  await page.goto(from);
  await page.getByRole('link', { name: 'Record a transaction' }).click();
  // Opened from an Account's page, the form has that Account chosen.
  await expect(page.getByLabel('Account').locator('option:checked')).toHaveText('Moved from');
  await record(page, '30', 'Wrong Account');
  await expect(page).toHaveURL(from);
  await expect(balance(page)).toHaveText(/^€\s70\.00$/);

  await page.getByRole('link', { name: 'Wrong Account' }).click();
  await expect(page).toHaveURL(/\/transactions\/[^/]+$/);
  const details = page.url();
  await page.getByRole('link', { name: 'Edit transaction' }).click();
  await expect(page).toHaveURL(/\/edit$/);
  const form = page.url();
  // The server renders the transaction's own Account as chosen.
  const rendered = await (
    await browser.newContext({
      javaScriptEnabled: false,
      storageState: await page.context().storageState(),
    })
  ).newPage();
  await rendered.goto(form);
  await expect(rendered.getByLabel('Account').locator('option:checked')).toHaveText('Moved from');
  await rendered.context().close();

  await record(page, '30', 'Right Account', 'Moved to');

  // Its address stays valid.
  await expect(page).toHaveURL(details);
  await expect(page.getByRole('link', { name: 'Moved to' })).toHaveAttribute('href', to);
  await page.goto(from);
  await expect(balance(page)).toHaveText(/^€\s100\.00$/);
  await expect(page.getByRole('row').filter({ hasText: 'Account' })).toHaveCount(0);
  await page.goto(to);
  await expect(balance(page)).toHaveText(/^€\s20\.00$/);
  await expect(page.getByRole('table')).toContainText('Right Account');
});
