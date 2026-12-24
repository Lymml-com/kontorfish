import { expect, Page, test } from '@playwright/test';

/** Creates an Account in euros through the API and returns its page's address. */
async function createAccount(page: Page, name: string): Promise<string> {
  const response = await page.request.post('/api/accounts', {
    data: { name, type: 'checking', currency: 'EUR' },
  });
  expect(response.status()).toBe(201);
  return `/accounts/${(await response.json()).id}`;
}

/** The day this many days after today in UTC, such as `2026-12-31`. */
const dayFromToday = (days: number) => new Date(Date.now() + days * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);

/** As the page shows a day in American English. */
const shown = (day: string) => day.replace(/^(\d+)-(\d+)-(\d+)$/, '$2/$3/$1');

test('a User sets up a recurring transaction and finds it in the list', async ({ page, browser }) => {
  const account = await createAccount(page, 'Recurring');
  const [firstDate, endDate] = [dayFromToday(30), dayFromToday(400)];

  await page.goto('/');
  await page.getByRole('link', { name: 'Recurring transactions' }).click();
  await expect(page).toHaveURL('/recurring-transactions');
  await page.getByRole('link', { name: /^Set up/ }).click();
  await expect(page.getByLabel('Expense')).toBeChecked();
  const save = page.getByRole('button', { name: 'Save' });
  // Enabled once the app runs in the browser.
  await expect(save).toBeEnabled();
  await page.getByLabel('Account').selectOption({ label: 'Recurring' });
  await page.getByLabel('Amount', { exact: true }).fill('1,200');
  await page.getByLabel('Payee').fill('Landlord');
  await page.getByLabel('Every').fill('0');
  await page.getByLabel('First date').fill(dayFromToday(-30));
  await save.click();

  await expect(page.getByRole('alert').getByRole('listitem')).toHaveText([
    'Enter a title.',
    'The number in the interval has to be from 1 to 100.',
    /^The first date can't be before today, \d\d\/\d\d\/\d{4}\.$/,
  ]);
  await expect(page.getByLabel('Amount', { exact: true })).toHaveValue('1,200');

  await page.getByLabel('Title').fill('Recurring rent');
  await page.getByLabel('Every').fill('3');
  await page.getByLabel('First date').fill(firstDate);
  await page.getByLabel('End date').fill(endDate);
  await save.click();

  await expect(page).toHaveURL('/recurring-transactions');
  const row = page.getByRole('row').filter({ hasText: 'Recurring rent' });
  await expect(row.getByRole('rowheader')).toHaveText(/^\s*Recurring rent\s+Landlord\s*$/);
  await expect(row.getByRole('cell')).toHaveText([
    /^\s*-€\s1,200\.00\s*$/,
    'Recurring',
    'Every 3 months',
    shown(firstDate),
    shown(endDate),
  ]);

  // The server renders the same list.
  const context = await browser.newContext({
    javaScriptEnabled: false,
    storageState: await page.context().storageState(),
  });
  const rendered = await context.newPage();
  await rendered.goto('/recurring-transactions');
  await expect(rendered.getByRole('row').filter({ hasText: 'Recurring rent' })).toContainText('Every 3 months');
  await context.close();

  // It isn't a transaction, so nothing has happened on the Account.
  await page.goto(account);
  await expect(page.getByText("This Account doesn't have any transactions yet.")).toBeVisible();
  await expect(page.getByRole('definition')).toHaveText(/^€\s0\.00$/);
});
