import { Browser, expect, Page, test } from '@playwright/test';

/** Creates an Account through the API, as a form's test has already checked that, and returns its page's address. */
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

const english = { amount: 'Amount', title: 'Title', payee: 'Payee', save: 'Save' };
const german = { amount: 'Betrag', title: 'Titel', payee: 'Zahlungspartner', save: 'Speichern' };

/** Fills in and submits the form that the page shows. */
async function record(page: Page, amount: string, title: string, payee = '', texts = english): Promise<void> {
  const button = page.getByRole('button', { name: texts.save });
  // Enabled once the app runs in the browser.
  await expect(button).toBeEnabled();
  await page.getByLabel(texts.amount, { exact: true }).fill(amount);
  await page.getByLabel(texts.title).fill(title);
  await page.getByLabel(texts.payee).fill(payee);
  await button.click();
}

/** The texts of each transaction's row, from top to bottom. */
const rows = async (page: Page) =>
  (await page.getByRole('table').locator('tbody tr').allInnerTexts()).map((row) =>
    row.trim().replace(/\s+/g, ' '),
  );

/** With JavaScript off, whatever the page shows came from the server-rendered HTML. */
async function openWithoutJavaScript(browser: Browser, page: Page, locale?: string): Promise<Page> {
  const context = await browser.newContext({
    javaScriptEnabled: false,
    locale,
    storageState: await page.context().storageState(),
  });
  return context.newPage();
}

test('a User records an expense and income and sees both in the list and the balance', async ({ page }) => {
  const address = await createAccount(page, 'Spending', 10000);
  await page.goto('/');
  await page.getByRole('link', { name: 'Spending', exact: true }).click();
  await expect(page).toHaveURL(address);
  await expect(page.getByRole('definition')).toHaveText(/^€\s100\.00$/);

  await page.getByRole('link', { name: 'Record a transaction' }).click();
  await expect(page.getByLabel('Expense')).toBeChecked();
  await record(page, '12.50', 'Groceries', 'Corner shop');
  await expect(page).toHaveURL(address);
  await expect(page.getByRole('definition')).toHaveText(/^€\s87\.50$/);

  await page.getByRole('link', { name: 'Record a transaction' }).click();
  await page.getByLabel('Income').check();
  await record(page, '3,000', 'Salary');
  await expect(page.getByRole('definition')).toHaveText(/^€\s3,087\.50$/);
  expect(await rows(page)).toEqual([
    expect.stringMatching(/^[\d/]+ Salary Unknown payee € 3,000\.00$/),
    expect.stringMatching(/^[\d/]+ Groceries Corner shop -€ 12\.50$/),
    expect.stringMatching(/^[\d/]+ Starting balance € 100\.00$/),
  ]);

  await page.getByRole('link', { name: 'Go to your Accounts' }).click();
  await expect(page.getByRole('row').filter({ hasText: 'Spending' })).toContainText(/€\s3,087\.50/);
});

test('a User enters a new payee and picks it for a second transaction', async ({ page }) => {
  const address = await createAccount(page, 'Market days');
  await page.goto(`${address}/transactions/new`);
  await record(page, '12.50', 'Cheese', 'Cheese stall');
  await expect(page).toHaveURL(address);

  await page.getByRole('link', { name: 'Record a transaction' }).click();
  await expect(page.getByRole('button', { name: 'Save' })).toBeEnabled();
  await page.getByLabel('Amount', { exact: true }).fill('8');
  await page.getByLabel('Title').fill('More cheese');
  const payee = page.getByRole('combobox', { name: 'Payee' });
  await payee.click();
  // Tests that run at the same time may have used others since.
  await expect(page.getByRole('group', { name: 'Payees' }).getByRole('option').first()).toBeVisible();
  await payee.pressSequentially('STALL');
  await expect(page.getByRole('status')).toHaveText('This is a new payee.');
  await page.getByRole('group', { name: 'Payees' }).getByRole('option', { name: 'Cheese stall' }).click();
  await expect(payee).toHaveValue('Cheese stall');
  await expect(page.getByRole('status')).toHaveText('This payee already exists.');
  await page.getByRole('button', { name: 'Save' }).click();

  await expect(page).toHaveURL(address);
  expect(await rows(page)).toEqual([
    expect.stringMatching(/^[\d/]+ More cheese Cheese stall -€ 8\.00$/),
    expect.stringMatching(/^[\d/]+ Cheese Cheese stall -€ 12\.50$/),
  ]);
});

test('a User sees everything that is wrong with a transaction at once and keeps what they entered', async ({
  page,
}) => {
  const address = await createAccount(page, 'Mistakes');
  await page.goto(`${address}/transactions/new`);
  await expect(page.getByRole('button', { name: 'Save' })).toBeEnabled();
  await page.getByLabel('Date').fill('0226-12-31');
  await record(page, '1.234', '  ', 'a'.repeat(101));

  await expect(page.getByRole('alert').getByRole('listitem')).toHaveText([
    'The amount can have at most 2 decimal places. Enter it like 1,234.56.',
    "The date can't be before 01/01/1900.",
    'Enter a title.',
    'The payee can have at most 100 characters.',
  ]);
  await expect(page.getByLabel('Amount', { exact: true })).toHaveValue('1.234');

  await page.getByLabel('Date').fill('2026-12-01');
  await record(page, '1.23', 'Corrected');
  await expect(page).toHaveURL(address);
  expect(await rows(page)).toEqual(['12/01/2026 Corrected Unknown payee -€ 1.23']);
});

test('a User turns an expense into income and then deletes it', async ({ page, browser }) => {
  const address = await createAccount(page, 'Corrections');
  // Before the transaction, which would otherwise need a warning.
  const started = await page.request.post(`/api${address}/starting-balance`, {
    data: { amount: 10000, date: '2026-11-01', timeZone: 'UTC' },
  });
  expect(started.status()).toBe(201);
  await page.goto(`${address}/transactions/new`);
  await page.getByLabel('Date').fill('2026-12-01');
  // The first line break would be lost if the rendered page left it to the HTML parser.
  await page.getByLabel('Description').fill('\nStale\nbread');
  await record(page, '1,012.50', 'Groceries', 'Corner shop');

  await page.getByRole('link', { name: 'Groceries' }).click();
  await expect(page).toHaveURL(/\/transactions\/[^/]+$/);
  const details = page.url();
  const rendered = await openWithoutJavaScript(browser, page);
  await rendered.goto(details);
  for (const shown of [page, rendered]) {
    await expect(shown.getByRole('heading', { name: 'Groceries' })).toBeVisible();
    await expect(shown.getByRole('definition')).toHaveText([
      /^-€\s1,012\.50$/,
      'Expense',
      '12/01/2026',
      'Corrections',
      'Corner shop',
      /Stale\nbread$/,
    ]);
  }
  await rendered.context().close();

  await page.getByRole('button', { name: 'Edit transaction' }).click();
  await expect(page.getByLabel('Expense')).toBeChecked();
  await expect(page.getByLabel('Amount', { exact: true })).toHaveValue('1,012.50');
  await expect(page.getByLabel('Date')).toHaveValue('2026-12-01');
  await expect(page.getByLabel('Title')).toHaveValue('Groceries');
  await expect(page.getByLabel('Payee')).toHaveValue('Corner shop');
  await expect(page.getByLabel('Description')).toHaveValue('\nStale\nbread');
  await page.getByLabel('Income').check();
  await record(page, '3', 'Refund');

  await expect(page.getByRole('dialog')).toBeHidden();
  await expect(page).toHaveURL(details);
  await expect(page.getByRole('heading', { name: 'Refund' })).toBeVisible();
  await expect(page.getByRole('definition').filter({ hasText: 'Income' })).toBeVisible();
  await page.getByRole('link', { name: 'Corrections' }).click();
  await expect(page).toHaveURL(address);
  await expect(page.getByRole('definition')).toHaveText(/^€\s103\.00$/);
  expect(await rows(page)).toContain('12/01/2026 Refund Unknown payee € 3.00');

  await page.getByRole('link', { name: 'Refund' }).click();
  await page.getByRole('button', { name: 'Delete transaction' }).click();
  await expect(page.getByRole('dialog', { name: 'Delete “Refund”?' })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog')).toBeHidden();
  await page.getByRole('button', { name: 'Delete transaction' }).click();
  await page.getByRole('button', { name: 'Delete', exact: true }).click();

  await expect(page).toHaveURL(address);
  await expect(page.getByRole('definition')).toHaveText(/^€\s100\.00$/);
  await expect(page.getByRole('row').filter({ hasText: 'Refund' })).toHaveCount(0);
  await page.goto(details);
  await expect(page.getByRole('heading', { name: 'Transaction not found' })).toBeVisible();
});

test('a User is warned about a transaction before the starting balance and saves it anyway', async ({ page }) => {
  // The starting balance is dated today.
  const address = await createAccount(page, 'Late start', 10000);
  await page.goto(`${address}/transactions/new`);
  await expect(page.getByRole('button', { name: 'Save' })).toBeEnabled();
  await page.getByLabel('Date').fill('2026-12-01');
  await record(page, '12.50', 'Forgotten');

  const warning = page.getByRole('dialog', { name: 'Save it before the Account starts?' });
  await expect(warning).toContainText(/This Account starts on \d\d\/\d\d\/\d{4}\./);
  await warning.getByRole('button', { name: 'Go back' }).click();
  await expect(warning).toBeHidden();
  await expect(page.getByLabel('Title')).toHaveValue('Forgotten');
  await expect(page.getByLabel('Date')).toHaveValue('2026-12-01');

  await page.getByRole('button', { name: 'Save' }).click();
  await warning.getByRole('button', { name: 'Save anyway' }).click();

  await expect(page).toHaveURL(address);
  await expect(page.getByRole('definition')).toHaveText(/^€\s87\.50$/);
  expect(await rows(page)).toEqual([
    expect.stringMatching(/^[\d/]+ Starting balance € 100\.00$/),
    '12/01/2026 Forgotten Unknown payee -€ 12.50',
  ]);
});

test('a User is told that a transaction does not exist', async ({ page, browser }) => {
  const address = await createAccount(page, 'No such transaction', 500);
  const listed = await page.request.get(`/api${address}/transactions`);
  const [opening] = (await listed.json()).transactions;
  const rendered = await openWithoutJavaScript(browser, page);

  // The starting balance is not an expense or income that these pages could show.
  for (const id of [crypto.randomUUID(), 'not-an-id', opening.id]) {
    const response = await rendered.goto(`/transactions/${id}`);
    expect(response?.status()).toBe(404);
    await expect(rendered.getByRole('heading', { name: 'Transaction not found' })).toBeVisible();
  }
  // Where the form for editing used to be.
  await rendered.goto(`${address}/transactions/${opening.id}/edit`);
  await expect(rendered.getByRole('heading', { name: 'Page not found' })).toBeVisible();
  await rendered.context().close();
});

test('a User goes back from the form of a transaction, which keeps nothing', async ({ page }) => {
  const address = await createAccount(page, 'Left the form');
  const recorded = await page.request.post(`/api${address}/transactions`, {
    data: { amount: -100, date: '2026-12-01', title: 'Unchanged', timeZone: 'UTC', acceptBeforeStart: true },
  });
  expect(recorded.status()).toBe(201);
  // The form has to fill a phone's screen and scroll there.
  await page.setViewportSize({ width: 360, height: 480 });
  await page.goto(address);
  await page.getByRole('link', { name: 'Unchanged' }).click();
  await page.getByRole('button', { name: 'Edit transaction' }).click();
  const dialog = page.getByRole('dialog', { name: 'Edit transaction' });
  expect(await dialog.boundingBox()).toEqual({ x: 0, y: 0, width: 360, height: 480 });
  await page.getByLabel('Title').fill('Changed');
  await page.getByRole('button', { name: 'Cancel' }).scrollIntoViewIfNeeded();
  await expect(page.getByRole('button', { name: 'Cancel' })).toBeInViewport();

  await page.goBack();

  await expect(dialog).toBeHidden();
  await expect(page).toHaveURL(address);
  await expect(page.getByRole('link', { name: 'Unchanged' })).toBeVisible();
});

test.describe('in a German browser far ahead of UTC', () => {
  test.use({ locale: 'de-DE', timezoneId: 'Pacific/Kiritimati' });

  test('the date starts as today there, and the page is in German, also without JavaScript', async ({
    page,
    browser,
  }) => {
    const address = await createAccount(page, 'Weit voraus');
    await page.goto(address);
    await page.getByRole('link', { name: 'Erste Transaktion erfassen' }).click();
    // Kiritimati is 14 hours ahead of UTC all year.
    const today = new Date(Date.now() + 14 * 60 * 60 * 1000).toISOString().slice(0, 10);
    await expect(page.getByLabel('Datum')).toHaveValue(today);
    await record(page, '1.234,5', 'Miete', 'Vermieterin', german);

    await expect(page).toHaveURL(address);
    const shownDay = today.split('-').reverse().join('.');
    expect(await rows(page)).toEqual([`${shownDay} Miete Vermieterin -1.234,50 €`]);
    await expect(page.getByRole('definition')).toHaveText(/^-1\.234,50\s€$/);
    const textInBrowser = await page.locator('main').innerText();

    const rendered = await openWithoutJavaScript(browser, page, 'de-DE');
    await rendered.goto(address);
    expect(await rendered.locator('main').innerText()).toBe(textInBrowser);
    await rendered.context().close();
  });
});

test("an Account's page reuses the transactions it was rendered with", async ({ page }) => {
  const address = await createAccount(page, 'Rendered');
  const requests: string[] = [];
  page.on('request', (request) => requests.push(new URL(request.url()).pathname));

  await page.goto(address);
  await page.waitForLoadState('networkidle');

  await expect(page.getByText("This Account doesn't have any transactions yet.")).toBeVisible();
  expect(requests).not.toContain(`/api${address}/transactions`);
});

test('a User whose transaction was saved without an answer finds it on the Account', async ({ page }) => {
  const address = await createAccount(page, 'Silent');
  await page.goto(`${address}/transactions/new`);
  await page.route(`**/api${address}/transactions`, async (route) => {
    if (route.request().method() !== 'POST') return route.continue();
    await route.fetch();
    return route.abort();
  });

  await record(page, '5', 'Saved silently');
  await expect(page.getByRole('alert')).toContainText('may have been saved');
  await page.getByRole('link', { name: 'Cancel' }).click();

  await expect(page.getByRole('row').filter({ hasText: 'Saved silently' })).toBeVisible();
});

test('a User is told that an Account does not exist, also on the form', async ({ page, browser }) => {
  const rendered = await openWithoutJavaScript(browser, page);

  for (const id of [crypto.randomUUID(), 'not-an-id']) {
    for (const address of [`/accounts/${id}`, `/accounts/${id}/transactions/new`]) {
      const response = await rendered.goto(address);
      expect(response?.status()).toBe(404);
      await expect(rendered.getByRole('heading', { name: 'Account not found' })).toBeVisible();
    }
  }
  await rendered.context().close();
});
