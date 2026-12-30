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

test('a recurring transaction that starts today creates its first transaction right away', async ({ page }) => {
  const account = await createAccount(page, 'Starts today');
  await page.goto('/recurring-transactions/new');
  const save = page.getByRole('button', { name: 'Save' });
  // Enabled once the app runs in the browser.
  await expect(save).toBeEnabled();
  // As the form sees it, in the time zone of the browser.
  const [today, nextWeek] = await page.evaluate(() =>
    [0, 7].map((days) => {
      const now = new Date();
      const day = new Date(Date.UTC(now.getFullYear(), now.getMonth(), now.getDate() + days));
      return day.toISOString().slice(0, 10);
    }),
  );
  await page.getByLabel('Account').selectOption({ label: 'Starts today' });
  await page.getByLabel('Amount', { exact: true }).fill('12.50');
  await page.getByLabel('Title').fill('Weekly box');
  await page.getByLabel('Payee').fill('Farm');
  await page.getByLabel('Every').fill('1');
  await page.getByLabel('Weeks, months or years').selectOption({ label: 'weeks' });
  await page.getByLabel('First date').fill(today);
  await save.click();

  await expect(page).toHaveURL('/recurring-transactions');
  const row = page.getByRole('row').filter({ hasText: 'Weekly box' });
  await expect(row).toContainText(shown(nextWeek));

  await page.goto(account);
  const created = page.getByRole('row').filter({ hasText: 'Weekly box' });
  await expect(created).toHaveCount(1);
  await expect(created).toContainText('Farm');
  await expect(created).toContainText(shown(today));
  await expect(page.getByRole('definition')).toHaveText(/^\s*-€\s12\.50\s*$/);
});

test('a recurring transaction with another Account that is due today creates both sides of a transfer', async ({ page }) => {
  const checking = await createAccount(page, 'Plan checking');
  const savings = await createAccount(page, 'Plan savings');
  await page.goto('/recurring-transactions/new');
  const save = page.getByRole('button', { name: 'Save' });
  // Enabled once the app runs in the browser. The first date starts as today.
  await expect(save).toBeEnabled();
  await page.getByLabel('Account', { exact: true }).selectOption({ label: 'Plan checking' });
  await page.getByLabel('Amount', { exact: true }).fill('50');
  await page.getByLabel('Title').fill('Monthly plan');
  await page.getByLabel('Payee').fill('plan savings');
  await expect(page.getByRole('status')).toContainText('to “Plan savings”');
  await save.click();

  await expect(page).toHaveURL('/recurring-transactions');
  const row = page.getByRole('row').filter({ hasText: 'Monthly plan' });
  await expect(row).toHaveCount(1);
  await expect(row.getByRole('rowheader')).toHaveText(/^\s*Monthly plan\s+→\sPlan savings\s*$/);

  // Saving it again keeps the other Account.
  await row.getByRole('link', { name: 'Monthly plan' }).click();
  await page.getByRole('button', { name: 'Edit recurring transaction' }).click();
  const dialog = page.getByRole('dialog', { name: 'Edit recurring transaction' });
  await expect(dialog.getByLabel('Payee')).toHaveValue('Plan savings');
  await save.click();
  await expect(dialog).toBeHidden();
  await expect(page.getByRole('heading', { name: 'Monthly plan' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Plan savings' })).toBeVisible();

  for (const [account, balance, other] of [
    [checking, /^\s*-€\s50\.00\s*$/, /→\sPlan savings/],
    [savings, /^\s*€\s50\.00\s*$/, /←\sPlan checking/],
  ] as const) {
    await page.goto(account);
    await expect(row).toHaveCount(1);
    await expect(row).toContainText(other);
    await expect(row).toContainText('Recurring');
    await expect(page.getByRole('definition')).toHaveText(balance);
  }
});

test('a User changes a recurring transaction, which leaves its transactions alone, and ends it', async ({ page }) => {
  const account = await createAccount(page, 'Changed');
  const today = dayFromToday(0);
  const created = await page.request.post(`/api${account}/recurring-transactions`, {
    data: {
      amount: -80000,
      title: 'Changing rent',
      intervalCount: 1,
      intervalUnit: 'months',
      firstDate: today,
      timeZone: 'Etc/UTC',
    },
  });
  expect(created.status()).toBe(201);
  const row = page.getByRole('row').filter({ hasText: 'Changing rent' });
  const heading = page.getByRole('heading', { name: 'Changing rent' });
  const edit = page.getByRole('button', { name: 'Edit recurring transaction' });
  const form = page.getByRole('dialog', { name: 'Edit recurring transaction' });
  const save = form.getByRole('button', { name: 'Save' });

  await page.goto('/recurring-transactions');
  await row.getByRole('link', { name: 'Changing rent' }).click();
  await edit.click();
  await expect(form.getByLabel('Amount', { exact: true })).toHaveValue('800.00');
  const details = page.url();
  await expect(form.getByLabel('Account')).toHaveValue(account.replace('/accounts/', ''));
  await page.getByLabel('Amount', { exact: true }).fill('850');
  await page.getByLabel('Every').fill('2');
  await page.getByLabel('Weeks, months or years').selectOption({ label: 'weeks' });
  await page.getByLabel('Next date').fill(dayFromToday(-3));
  await save.click();
  await expect(page.getByRole('alert')).toHaveText(/The next date can't be before today/);
  await page.getByLabel('Next date').fill(dayFromToday(10));
  await save.click();

  // Closing the question saves nothing and keeps the input.
  const question = page.getByRole('dialog', { name: 'Which transactions should change?' });
  await expect(question).toHaveAccessibleDescription(/^1 transaction that already exists can change, too\. “All” also overwrites/);
  await page.keyboard.press('Escape');
  await expect(question).toBeHidden();
  await expect(save).toBeFocused();
  await expect(page.getByLabel('Amount', { exact: true })).toHaveValue('850');
  await save.click();
  await question.getByRole('button', { name: 'Only future ones' }).click();

  await expect(form).toBeHidden();
  await expect(edit).toBeFocused();
  await expect(page.getByText('-€\u00a0850.00')).toBeVisible();
  await expect(page.getByText('Every 2 weeks')).toBeVisible();
  await expect(page.getByText(shown(dayFromToday(10)))).toBeVisible();

  // An end date before the next date ends it.
  await edit.click();
  await expect(form.getByLabel('Next date')).toHaveValue(dayFromToday(10));
  await page.getByLabel('End date').fill(dayFromToday(9));
  await save.click();
  await expect(form).toBeHidden();
  await expect(page.getByText('Ended')).toBeVisible();
  await expect(page).toHaveURL(details);
  await expect(heading).toBeVisible();
  // The form is a dialog without an address.
  expect((await page.goto(`${details}/edit`))?.status()).toBe(404);

  await page.goto(account);
  const transaction = page.getByRole('row').filter({ hasText: 'Changing rent' });
  await expect(transaction).toHaveCount(1);
  await expect(transaction).toContainText('-€\u00a0800.00');
});

test('a User changes a recurring transaction together with the transactions it has created', async ({ page }) => {
  const account = await createAccount(page, 'All changed');
  const created = await page.request.post(`/api${account}/recurring-transactions`, {
    data: {
      amount: -1000,
      title: 'Streaming',
      intervalCount: 1,
      intervalUnit: 'months',
      firstDate: dayFromToday(0),
      timeZone: 'Etc/UTC',
    },
  });
  expect(created.status()).toBe(201);

  await page.goto(`/recurring-transactions/${(await created.json()).id}`);
  await page.getByRole('button', { name: 'Edit recurring transaction' }).click();
  const form = page.getByRole('dialog', { name: 'Edit recurring transaction' });
  await form.getByLabel('Amount', { exact: true }).fill('12');
  await form.getByLabel('Payee').fill('Provider');
  await form.getByRole('button', { name: 'Save' }).click();
  await page.getByRole('dialog', { name: 'Which transactions should change?' }).getByRole('button', { name: 'All', exact: true }).click();

  await expect(form).toBeHidden();
  await expect(page.getByRole('heading', { name: 'Streaming' })).toBeVisible();
  await expect(page.getByText('-€\u00a012.00')).toBeVisible();
  await page.goto(account);
  const transaction = page.getByRole('row').filter({ hasText: 'Streaming' });
  await expect(transaction).toHaveCount(1);
  await expect(transaction).toContainText('-€\u00a012.00');
  await expect(transaction).toContainText('Provider');
  await expect(page.getByRole('definition')).toHaveText(/^\s*-€\s12\.00\s*$/);
});

test('a User deletes a recurring transaction, and what it has created stays', async ({ page }) => {
  const account = await createAccount(page, 'Deleted');
  const created = await page.request.post(`/api${account}/recurring-transactions`, {
    data: {
      amount: -1500,
      title: 'Cancelled subscription',
      intervalCount: 1,
      intervalUnit: 'months',
      firstDate: dayFromToday(0),
      timeZone: 'Etc/UTC',
    },
  });
  expect(created.status()).toBe(201);
  const row = page.getByRole('row').filter({ hasText: 'Cancelled subscription' });
  const remove = page.getByRole('button', { name: 'Delete recurring transaction' });
  const dialog = page.getByRole('dialog', { name: 'Delete “Cancelled subscription”?' });

  await page.goto('/recurring-transactions');
  await row.getByRole('link', { name: 'Cancelled subscription' }).click();
  await expect(page.getByRole('heading', { name: 'Cancelled subscription' })).toBeVisible();
  const details = page.url();
  await remove.click();
  await expect(dialog).toContainText('The transactions it has already created stay.');
  await dialog.getByRole('button', { name: 'Cancel' }).click();
  await expect(dialog).toBeHidden();
  await expect(page).toHaveURL(details);
  await remove.click();
  await dialog.getByRole('button', { name: 'Delete' }).click();

  await expect(page).toHaveURL('/recurring-transactions');
  await expect(page.getByRole('heading', { name: 'Recurring transactions' })).toBeVisible();
  await expect(row).toHaveCount(0);
  expect((await page.goto(details))?.status()).toBe(404);
  await expect(page.getByRole('heading', { name: 'Recurring transaction not found' })).toBeVisible();

  await page.goto(account);
  await expect(row).toHaveCount(1);
  await expect(row).toContainText('-€\u00a015.00');
  await expect(page.getByRole('definition')).toHaveText(/^\s*-€\s15\.00\s*$/);
});

test('a User recognises a created transaction and gets from it to its recurring transaction', async ({ page }) => {
  const account = await createAccount(page, 'Marked');
  const recorded = await page.request.post(`/api${account}/recurring-transactions`, {
    data: {
      amount: -1999,
      title: 'Marked subscription',
      intervalCount: 1,
      intervalUnit: 'months',
      firstDate: dayFromToday(0),
      timeZone: 'Etc/UTC',
    },
  });
  expect(recorded.status()).toBe(201);
  const byHand = await page.request.post(`/api${account}/transactions`, {
    data: { amount: -500, date: dayFromToday(-1), title: 'Entered by hand', timeZone: 'Etc/UTC' },
  });
  expect(byHand.status()).toBe(201);

  await page.goto(account);
  await expect(page.getByRole('rowheader')).toHaveText([
    /^\s*Marked subscription\s*Unknown payee\s*Recurring\s*$/,
    /^\s*Entered by hand\s*Unknown payee\s*$/,
  ]);

  // The mark stays when the transaction is edited.
  await page.getByRole('link', { name: 'Marked subscription' }).click();
  await page.getByRole('button', { name: 'Edit transaction' }).click();
  const save = page.getByRole('button', { name: 'Save' });
  await expect(save).toBeEnabled();
  await page.getByLabel('Title').fill('More expensive this month');
  await save.click();
  await expect(page.getByRole('heading', { name: 'More expensive this month' })).toBeVisible();
  await page.getByRole('link', { name: 'Marked', exact: true }).click();
  await expect(page).toHaveURL(account);
  await expect(page.getByRole('rowheader').first()).toHaveText(/^\s*More expensive this month\s*Unknown payee\s*Recurring\s*$/);

  await page.getByRole('link', { name: 'More expensive this month' }).click();
  await page.getByRole('link', { name: 'Marked subscription' }).click();

  await expect(page).toHaveURL(/\/recurring-transactions\/[^/]+$/);
  await expect(page.getByRole('heading', { name: 'Marked subscription' })).toBeVisible();
  await expect(page.getByText('-€\u00a019.99')).toBeVisible();
});
