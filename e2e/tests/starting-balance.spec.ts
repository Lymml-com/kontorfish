import { Browser, expect, Page, test } from '@playwright/test';

/**
 * Creates an Account through the API, with an expense on 1 December 2026, and returns its page's address. The starting
 * balance is dated today, so the expense is before it.
 */
async function createAccount(page: Page, name: string, startingBalance: number | null): Promise<string> {
  const created = await page.request.post('/api/accounts', {
    data: {
      name,
      type: 'checking',
      currency: 'EUR',
      startingBalance: startingBalance === null ? null : { amount: startingBalance, timeZone: 'UTC' },
    },
  });
  expect(created.status()).toBe(201);
  const address = `/accounts/${(await created.json()).id}`;
  const recorded = await page.request.post(`/api${address}/transactions`, {
    data: { title: 'Groceries', amount: -1250, date: '2026-12-01', timeZone: 'UTC', acceptBeforeStart: true },
  });
  expect(recorded.status()).toBe(201);
  return address;
}

/** Fills in and submits the form that the page shows. */
async function save(page: Page, amount: string, date?: string): Promise<void> {
  const button = page.getByRole('button', { name: 'Save' });
  // Enabled once the app runs in the browser.
  await expect(button).toBeEnabled();
  await page.getByLabel('Amount', { exact: true }).fill(amount);
  if (date) await page.getByLabel('Date').fill(date);
  await button.click();
}

/** Opens the details of the starting balance from its Account's page. */
async function openStartingBalance(page: Page, address: string): Promise<void> {
  await page.goto(address);
  await page.getByRole('link', { name: 'Starting balance', exact: true }).click();
  await expect(page).toHaveURL(/\/transactions\/[\da-f-]+$/);
  await expect(page.getByRole('heading', { name: 'Starting balance' })).toBeVisible();
}

/** The texts of each transaction's row, from top to bottom. */
const rows = async (page: Page) =>
  (await page.getByRole('table').locator('tbody tr').allInnerTexts()).map((row) =>
    row.trim().replace(/\s+/g, ' '),
  );

/** With JavaScript off, whatever the page shows came from the server-rendered HTML. */
async function openWithoutJavaScript(browser: Browser, page: Page): Promise<Page> {
  const context = await browser.newContext({
    javaScriptEnabled: false,
    storageState: await page.context().storageState(),
  });
  return context.newPage();
}

test('a User corrects the amount and date of a starting balance', async ({ page, browser }) => {
  const address = await createAccount(page, 'Mistyped', 10000);
  await openStartingBalance(page, address);

  const rendered = await openWithoutJavaScript(browser, page);
  await rendered.goto(page.url());
  await expect(rendered.getByRole('definition').first()).toHaveText(/^€\s100\.00$/);
  await rendered.context().close();

  await page.getByRole('button', { name: 'Correct starting balance' }).click();
  await expect(page.getByLabel('Amount', { exact: true })).toHaveValue('100.00');
  await save(page, '-1,000.75', '2026-11-01');

  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(page.getByRole('definition')).toHaveText([/^-€\s1,000\.75$/, '11/01/2026', 'Mistyped']);
  await page.getByRole('link', { name: 'Mistyped' }).click();
  await expect(page).toHaveURL(address);
  await expect(page.getByRole('link', { name: 'Add a starting balance' })).toHaveCount(0);
  await expect(page.getByRole('definition')).toHaveText(/^-€\s1,013\.25$/);
  expect(await rows(page)).toEqual(['12/01/2026 Groceries Unknown payee -€ 12.50', '11/01/2026 Starting balance -€ 1,000.75']);
});

test('a User sees what is wrong with a starting balance', async ({ page }) => {
  const address = await createAccount(page, 'Wrong start', 10000);
  await openStartingBalance(page, address);
  await page.getByRole('button', { name: 'Correct starting balance' }).click();
  await save(page, '0', '2099-01-01');

  await expect(page.getByRole('alert').getByRole('listitem')).toHaveText([
    "The amount can't be 0.",
    /^The date can't be after \d\d\/\d\d\/\d{4}\.$/,
  ]);
  await page.goto(address);
  await expect(page.getByRole('definition')).toHaveText(/^€\s87\.50$/);
});

test.describe('in a browser far ahead of UTC', () => {
  test.use({ timezoneId: 'Pacific/Kiritimati' });

  test('a User deletes the starting balance and adds another one, dated today there', async ({ page, browser }) => {
    const address = await createAccount(page, 'Fresh start', 10000);
    await openStartingBalance(page, address);
    const details = page.url();
    await page.getByRole('button', { name: 'Delete starting balance' }).click();
    await expect(page.getByRole('dialog', { name: 'Delete the starting balance?' })).toBeVisible();
    await page.getByRole('button', { name: 'Delete', exact: true }).click();

    await expect(page).toHaveURL(address);
    await expect(page.getByRole('definition')).toHaveText(/^-€\s12\.50$/);
    expect(await rows(page)).toEqual(['12/01/2026 Groceries Unknown payee -€ 12.50']);

    const rendered = await openWithoutJavaScript(browser, page);
    const response = await rendered.goto(details);
    expect(response?.status()).toBe(404);
    await expect(rendered.getByRole('heading', { name: 'Transaction not found' })).toBeVisible();
    // The form for correcting it is a dialog without an address.
    await rendered.goto(`${address}/starting-balance/edit`);
    await expect(rendered.getByRole('heading', { name: 'Page not found' })).toBeVisible();
    await rendered.context().close();

    await page.getByRole('link', { name: 'Add a starting balance' }).click();
    await expect(page).toHaveURL(`${address}/starting-balance/new`);
    // Kiritimati is 14 hours ahead of UTC all year.
    const today = new Date(Date.now() + 14 * 60 * 60 * 1000).toISOString().slice(0, 10);
    await expect(page.getByLabel('Date')).toHaveValue(today);
    await save(page, '50', '2026-11-30');

    await expect(page).toHaveURL(address);
    await expect(page.getByRole('definition')).toHaveText(/^€\s37\.50$/);
    expect(await rows(page)).toEqual(['12/01/2026 Groceries Unknown payee -€ 12.50', '11/30/2026 Starting balance € 50.00']);
    await expect(page.getByRole('link', { name: 'Add a starting balance' })).toHaveCount(0);
  });
});

test('an Account gets no second starting balance', async ({ page }) => {
  const address = await createAccount(page, 'Only one', null);
  await page.goto(`${address}/starting-balance/new`);
  const added = await page.request.post(`/api${address}/starting-balance`, {
    data: { amount: 100, date: '2026-11-01', timeZone: 'UTC' },
  });
  expect(added.status()).toBe(201);

  await save(page, '5', '2026-11-02');

  await expect(page.getByRole('alert')).toHaveText(
    'This Account already has a starting balance. Correct that one instead.',
  );
  await page.goto(address);
  await expect(page.getByRole('definition')).toHaveText(/^-€\s11\.50$/);
});
