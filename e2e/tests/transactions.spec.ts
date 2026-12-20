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
const german = { amount: 'Betrag', title: 'Titel', payee: 'Empfänger oder Auftraggeber', save: 'Speichern' };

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
    expect.stringMatching(/^[\d/]+ Salary € 3,000\.00$/),
    expect.stringMatching(/^[\d/]+ Groceries Corner shop -€ 12\.50$/),
    expect.stringMatching(/^[\d/]+ Starting balance € 100\.00$/),
  ]);

  await page.getByRole('link', { name: 'Go to your Accounts' }).click();
  await expect(page.getByRole('row').filter({ hasText: 'Spending' })).toContainText(/€\s3,087\.50/);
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
  expect(await rows(page)).toEqual(['12/01/2026 Corrected -€ 1.23']);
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
