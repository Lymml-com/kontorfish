import { expect, Page, test } from '@playwright/test';

async function createAccount(page: Page, name: string): Promise<string> {
  const response = await page.request.post('/api/accounts', {
    data: { name, type: 'checking', currency: 'EUR', startingBalance: { amount: 0, timeZone: 'UTC' } },
  });
  expect(response.status()).toBe(201);
  return `/accounts/${(await response.json()).id}`;
}

async function record(
  page: Page,
  address: string,
  title: string,
  payee: string | null,
  { amount = -1000, date = daysAgo(5) } = {},
): Promise<void> {
  const response = await page.request.post(`/api${address}/transactions`, {
    data: { title, amount, date, payeeName: payee, timeZone: 'UTC', acceptBeforeStart: true },
  });
  expect(response.status()).toBe(201);
}

function daysAgo(count: number): string {
  return new Date(Date.now() - count * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
}

/** Opens a payee's page from the list, goes on to its form and saves another name for it. */
async function rename(page: Page, from: string, to: string): Promise<void> {
  await page.getByRole('link', { name: from, exact: true }).click();
  await page.getByRole('link', { name: 'Edit payee' }).click();
  await expect(page.getByLabel('Name', { exact: true })).toHaveValue(from);
  await page.getByLabel('Name', { exact: true }).fill(to);
  await page.getByRole('button', { name: 'Save' }).click();
}

/** Fills in and submits the form for a new transaction. */
async function enter(page: Page, kind: string, amount: string, title: string, payee: string): Promise<void> {
  // Enabled once the app runs in the browser.
  await expect(page.getByRole('button', { name: 'Save' })).toBeEnabled();
  await page.getByLabel(kind).check();
  await page.getByLabel('Amount', { exact: true }).fill(amount);
  await page.getByLabel('Title').fill(title);
  await page.getByLabel('Payee').fill(payee);
  await page.getByRole('button', { name: 'Save' }).click();
}

test('a User renames a payee and then merges it into the one that has the new name', async ({ page }) => {
  const address = await createAccount(page, 'Bakery visits');
  await record(page, address, 'Bread', 'Bakery Mill');
  await record(page, address, 'Rolls', 'Bakry');

  await page.goto('/payees');
  await rename(page, 'Bakry', 'Bakery Mill Lane');
  await expect(page).toHaveURL('/payees');
  await expect(page.getByRole('link', { name: 'Bakry', exact: true })).toHaveCount(0);

  await rename(page, 'Bakery Mill Lane', ' bakery mill ');
  const dialog = page.getByRole('dialog', { name: 'Merge “Bakery Mill Lane” into “Bakery Mill”?' });
  await expect(dialog).toContainText('1 transaction');
  await expect(dialog).toContainText("This can't be undone.");
  await dialog.getByRole('button', { name: 'Merge' }).click();

  await expect(page).toHaveURL('/payees');
  const kept = page.getByRole('row').filter({ has: page.getByRole('link', { name: 'Bakery Mill', exact: true }) });
  await expect(kept.getByRole('cell')).toHaveText([/^€\s20\.00$/, /^€\s0\.00$/, /^-€\s20\.00$/, '2']);
  await expect(page.getByRole('link', { name: 'Bakery Mill Lane' })).toHaveCount(0);

  await page.goto(address);
  const transaction = (title: string) => page.getByRole('row').filter({ hasText: title });
  await expect(transaction('Bread')).toContainText(/Bakery Mill(?! Lane)/);
  await expect(transaction('Rolls')).toContainText(/Bakery Mill(?! Lane)/);
});

test("a User opens a payee from an Account's page and sees what was spent there and what came back", async ({ page }) => {
  const address = await createAccount(page, 'Shoes');
  await page.goto(address);
  await page.getByRole('link', { name: 'Record the first transaction' }).click();
  await enter(page, 'Expense', '80', 'Sneakers', 'Shoe shop');
  await expect(page).toHaveURL(address);
  await page.getByRole('link', { name: 'Record a transaction' }).click();
  await enter(page, 'Income', '30.50', 'Money back', 'Shoe shop');
  await expect(page).toHaveURL(address);

  const expense = page.getByRole('row').filter({ has: page.getByRole('link', { name: 'Sneakers', exact: true }) });
  await expense.getByRole('link', { name: 'Shoe shop' }).click();

  await expect(page).toHaveURL(/\/payees\/[^/]+$/);
  await expect(page.getByRole('heading', { name: 'Shoe shop' })).toBeVisible();
  await expect(page.getByRole('term')).toHaveText(['Expenses', 'Income', 'Difference']);
  await expect(page.getByRole('definition')).toHaveText([/^€\s80\.00$/, /^€\s30\.50$/, /^-€\s49\.50$/]);
  const transactions = page.getByRole('table', { name: 'Transactions', exact: true }).locator('tbody tr');
  await expect(transactions).toHaveCount(2);
  await expect(transactions.filter({ hasText: 'Money back' })).toContainText(/Shoes\s*€\s30\.50/);
  await expect(transactions.filter({ hasText: 'Sneakers' })).toContainText(/Shoes\s*-€\s80\.00/);
});

test('a User compares two payees in a period and opens one with the same period', async ({ page }) => {
  const address = await createAccount(page, 'Presents');
  await record(page, address, 'Puzzle', 'Harbour toys', { amount: -8000 });
  await record(page, address, 'Puzzle returned', 'Harbour toys', { amount: 5000, date: daysAgo(4) });
  await record(page, address, 'Dollhouse', 'Harbour toys', { amount: -50000, date: daysAgo(60) });
  await record(page, address, 'Tulips', 'Harbour flowers', { amount: -4000 });
  // The tests share the unknown payee, and no other one records anything on this day.
  const longAgo = '2001-02-03';
  await record(page, address, 'Train set', 'Harbour toys', { amount: -50000, date: longAgo });
  await record(page, address, 'Raffle ticket', null, { amount: -1500, date: longAgo });

  await page.goto('/payees');
  // The tests of other payees run at the same time.
  await page.getByLabel('Filter by name').fill('harbour');
  const rows = page.getByRole('table', { name: 'Payees' }).locator('tbody tr');
  await expect(rows).toHaveText([/^\s*Harbour toys.*-€\s530\.00\s*3\s*$/s, /^\s*Harbour flowers.*-€\s40\.00\s*1\s*$/s]);

  await page.getByRole('combobox', { name: 'Period' }).selectOption('Last 30 days');
  await expect(rows).toHaveText([/^\s*Harbour flowers.*-€\s40\.00\s*1\s*$/s, /^\s*Harbour toys.*-€\s30\.00\s*2\s*$/s]);
  await page.getByRole('button', { name: 'Expenses' }).click();
  await expect(page.getByRole('columnheader', { name: 'Expenses' })).toHaveAttribute('aria-sort', 'descending');
  await expect(rows).toHaveText([/Harbour toys/, /Harbour flowers/]);

  await page.getByRole('link', { name: 'Harbour toys' }).click();
  await expect(page).toHaveURL(/\/payees\/[^/]+\?period=last30Days$/);
  await expect(page.getByRole('definition')).toHaveText([/^€\s80\.00$/, /^€\s50\.00$/, /^-€\s30\.00$/]);
  await expect(page.getByRole('link', { name: 'Dollhouse' })).toHaveCount(0);

  await page.getByRole('link', { name: 'Go to your payees' }).click();
  await expect(page).toHaveURL('/payees?period=last30Days');
  await expect(page.getByRole('combobox', { name: 'Period' })).toHaveValue('last30Days');

  await page.getByRole('combobox', { name: 'Period' }).selectOption('Custom period');
  await page.getByLabel('First day').fill(longAgo);
  await page.getByLabel('Last day').fill(longAgo);
  await page.getByRole('button', { name: 'Show period' }).click();
  await expect(rows.nth(0)).toHaveText(/^\s*Harbour toys.*-€\s500\.00\s*1\s*$/s);
  await expect(rows.nth(1)).toHaveText(/^\s*Unknown payee.*-€\s15\.00\s*1\s*$/s);
  await page.getByLabel('Filter by name').fill('unknown');
  await expect(rows).toHaveText([/^\s*Unknown payee/]);

  await page.getByRole('link', { name: 'Unknown payee' }).click();
  await expect(page).toHaveURL(`/payees/unknown?period=custom&from=${longAgo}&to=${longAgo}`);
  await expect(page.getByRole('definition')).toHaveText([/^€\s15\.00$/, /^€\s0\.00$/]);
  await expect(page.getByRole('link', { name: 'Raffle ticket' })).toBeVisible();
});

test("a User shifts the period on a payee's page and finds an earlier expense", async ({ page }) => {
  const address = await createAccount(page, 'Garden');
  // In the browser's time zone, like the page.
  const today = await page.evaluate(() => {
    const now = new Date();
    return new Date(now.getTime() - now.getTimezoneOffset() * 60_000).toISOString().slice(0, 10);
  });
  const yearBefore = String(Number(today.slice(0, 4)) - 1);
  await record(page, address, 'Shovel', 'Garden centre', { date: today });
  await record(page, address, 'Apple tree', 'Garden centre', { date: `${yearBefore}-06-15` });
  const transaction = (title: string) => page.getByRole('link', { name: title, exact: true });
  const period = page.getByRole('combobox', { name: 'Period' });

  await page.goto('/payees');
  await page.getByRole('link', { name: 'Garden centre', exact: true }).click();
  // The list has a period, too.
  await expect(page.getByRole('heading', { name: 'Garden centre' })).toBeVisible();
  await period.selectOption('This year');
  await expect(transaction('Apple tree')).toHaveCount(0);
  await expect(transaction('Shovel')).toBeVisible();

  const back = page.getByRole('button', { name: 'Previous period' });
  await back.click();
  await expect(transaction('Apple tree')).toBeVisible();
  await expect(transaction('Shovel')).toHaveCount(0);
  await expect(back).toBeFocused();

  // The address has the period, so the server renders it, too.
  await page.reload();
  await expect(period.getByRole('option', { selected: true })).toHaveText(yearBefore);
  await expect(transaction('Apple tree')).toBeVisible();

  await period.selectOption('Custom period');
  await page.getByLabel('First day').fill(`${yearBefore}-06-16`);
  await page.getByRole('button', { name: 'Show period' }).click();
  await expect(page.getByText('There are no expenses or income with this payee in this period.')).toBeVisible();
  await page.getByLabel('First day').fill(`${yearBefore}-06-15`);
  await page.getByRole('button', { name: 'Show period' }).click();
  await expect(transaction('Apple tree')).toBeVisible();
});

test('a User finds an expense without a payee on the page of the unknown one and adds its payee', async ({ page }) => {
  const address = await createAccount(page, 'Market');
  const response = await page.request.post(`/api${address}/transactions`, {
    data: { title: 'Strawberries', amount: -1000, date: '2026-12-01', timeZone: 'UTC' },
  });
  expect(response.status()).toBe(201);

  await page.goto(address);
  await page.getByRole('link', { name: 'Unknown payee' }).click();
  await expect(page).toHaveURL('/payees/unknown');
  await expect(page.getByRole('heading', { name: 'Unknown payee' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Edit payee' })).toHaveCount(0);
  const strawberries = page.getByRole('link', { name: 'Strawberries', exact: true });
  // Whatever the day on which the test runs.
  await page.getByRole('combobox', { name: 'Period' }).selectOption('All time');
  await strawberries.click();

  await page.getByRole('button', { name: 'Edit transaction' }).click();
  const dialog = page.getByRole('dialog', { name: 'Edit transaction' });
  await dialog.getByLabel('Payee').fill('Fruit stall');
  await dialog.getByRole('button', { name: 'Save' }).click();
  await expect(dialog).toHaveCount(0);
  await expect(page.getByRole('link', { name: 'Fruit stall' })).toBeVisible();

  await page.goto('/payees/unknown?period=allTime');
  await expect(page.getByRole('term').first()).toHaveText('Expenses');
  await expect(strawberries).toHaveCount(0);
});
