import { expect, Page, test } from '@playwright/test';

/** The row of the Account with this name on the overview. */
const account = (page: Page, name: string) =>
  page.getByRole('row').filter({ has: page.getByRole('rowheader', { name, exact: true }) });

async function createAccount(
  page: Page,
  name: string,
  type: string,
  startingBalance = '',
): Promise<void> {
  const button = page.getByRole('button', { name: 'Create Account' });
  // Enabled once the app runs in the browser.
  await expect(button).toBeEnabled();
  await page.getByLabel('Name').fill(name);
  await page.getByLabel('Type').selectOption(type);
  await page.getByLabel('Starting balance').fill(startingBalance);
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

test.describe('in a German browser far ahead of UTC', () => {
  test.use({ locale: 'de-DE', timezoneId: 'Pacific/Kiritimati' });

  test('starting balances show up in the balances and the total, also without JavaScript', async ({
    page,
    browser,
  }) => {
    const total = (on: Page) => on.getByRole('row').filter({ hasText: 'Total' }).getByRole('cell');
    await page.goto('/accounts/new');
    await createAccount(page, 'Without a balance', 'Other');
    await expect(account(page, 'Without a balance')).toContainText(/\s0,00\s€/);
    const cents = async () => Number((await total(page).innerText()).replace(/[^\d-]/g, ''));
    const before = await cents();

    await page.goto('/accounts/new');
    await createAccount(page, 'Ambiguous', 'Checking', '1.234');
    await expect(page.getByRole('alert')).toContainText('at most 2 decimal places');
    await createAccount(page, 'Girokonto', 'Checking', '1234,56');
    await expect(account(page, 'Girokonto')).toContainText(/\s1\.234,56\s€/);
    await page.goto('/accounts/new');
    await createAccount(page, 'Overdrawn', 'Credit card', '-2500.5');
    await expect(account(page, 'Overdrawn')).toContainText(/\s-2\.500,50\s€/);
    expect(await cents()).toBe(before + 123456 - 250050);

    const rowsInBrowser = await page.getByRole('row').allInnerTexts();
    const withoutJavaScript = await browser.newContext({
      javaScriptEnabled: false,
      locale: 'de-DE',
      storageState: await page.context().storageState(),
    });
    const rendered = await withoutJavaScript.newPage();
    await rendered.goto('/');
    expect(await rendered.getByRole('row').allInnerTexts()).toEqual(rowsInBrowser);
    await withoutJavaScript.close();
  });

  test("a starting balance is dated today in the browser's time zone", async ({ page }) => {
    // 00:30 on the next day in Kiritimati.
    await page.clock.setFixedTime(new Date('2026-12-31T10:30:00Z'));
    await page.goto('/accounts/new');
    await page.route('**/api/accounts', (route) => route.abort());
    const request = page.waitForRequest((sent) => sent.method() === 'POST');

    await createAccount(page, 'Never saved', 'Cash', '-5');

    expect((await request).postDataJSON()).toMatchObject({
      startingBalance: { amount: -500, date: '2027-01-01' },
    });
  });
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
