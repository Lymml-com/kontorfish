import { Browser, expect, Page, test } from '@playwright/test';

/** The row of the Account with this name on the overview. */
const account = (page: Page, name: string) =>
  page.getByRole('row').filter({ has: page.getByRole('rowheader', { name, exact: true }) });

const english = { create: 'Create Account', name: 'Name', type: 'Type', startingBalance: 'Starting balance' };
const german = { create: 'Konto anlegen', name: 'Name', type: 'Art', startingBalance: 'Anfangsbestand' };

async function createAccount(
  page: Page,
  name: string,
  type: string,
  startingBalance = '',
  texts = english,
): Promise<void> {
  const button = page.getByRole('button', { name: texts.create });
  // Enabled once the app runs in the browser.
  await expect(button).toBeEnabled();
  await page.getByLabel(texts.name).fill(name);
  await page.getByLabel(texts.type).selectOption(type);
  await page.getByLabel(texts.startingBalance).fill(startingBalance);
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

test.describe('in a German browser far ahead of UTC', () => {
  test.use({ locale: 'de-DE', timezoneId: 'Pacific/Kiritimati' });

  test('the overview is in German and shows starting balances and the total, also without JavaScript', async ({
    page,
    browser,
  }) => {
    const total = (on: Page) => on.getByRole('row').filter({ hasText: 'Gesamt' }).getByRole('cell');
    await page.goto('/accounts/new');
    await createAccount(page, 'Without a balance', 'Sonstiges', '', german);
    await expect(account(page, 'Without a balance')).toContainText(/\s0,00\s€/);
    const cents = async () => Number((await total(page).innerText()).replace(/[^\d-]/g, ''));
    const before = await cents();

    await page.goto('/accounts/new');
    await createAccount(page, 'Savings', 'Sparkonto', '12.50', german);
    await expect(page.getByRole('alert')).toContainText('als Zahl wie 1.234,56');
    await createAccount(page, 'Savings', 'Sparkonto', '1234,56', german);
    // The type is translated, but not the name.
    await expect(account(page, 'Savings')).toContainText(/Sparkonto\s1\.234,56\s€/);
    await page.goto('/accounts/new');
    await createAccount(page, 'Overdrawn', 'Kreditkarte', '-2.500,5', german);
    await expect(account(page, 'Overdrawn')).toContainText(/\s-2\.500,50\s€/);
    await page.goto('/accounts/new');
    await createAccount(page, 'Whole thousands', 'Bargeld', '1.234', german);
    await expect(account(page, 'Whole thousands')).toContainText(/\s1\.234,00\s€/);
    expect(await cents()).toBe(before + 123456 - 250050 + 123400);

    await expect(page.getByRole('heading', { name: 'Konten' })).toBeVisible();
    await expect(page.getByRole('link', { name: 'Konto anlegen' })).toBeVisible();
    const textInBrowser = await page.locator('main').innerText();
    const withoutJavaScript = await browser.newContext({
      javaScriptEnabled: false,
      locale: 'de-DE',
      storageState: await page.context().storageState(),
    });
    const rendered = await withoutJavaScript.newPage();
    await rendered.goto('/');
    await expect(rendered.locator('html')).toHaveAttribute('lang', 'de');
    expect(await rendered.locator('main').innerText()).toBe(textInBrowser);
    await withoutJavaScript.close();
  });

  test("a starting balance is sent with the browser's time zone", async ({ page }) => {
    await page.goto('/accounts/new');
    await page.route('**/api/accounts', (route) => route.abort());
    const request = page.waitForRequest((sent) => sent.method() === 'POST');

    await createAccount(page, 'Never saved', 'Bargeld', '-5', german);

    expect((await request).postDataJSON()).toMatchObject({
      startingBalance: { amount: -500, timeZone: 'Pacific/Kiritimati' },
    });
  });
});

test.describe('in a browser that reports an old time zone name', () => {
  test.use({ timezoneId: 'Asia/Calcutta' });

  // Whether the API knows such names depends on the time zone data in the image.
  test('a User creates an Account with a starting balance', async ({ page }) => {
    await page.goto('/accounts/new');
    expect(await page.evaluate(() => Intl.DateTimeFormat().resolvedOptions().timeZone)).toBe(
      'Asia/Calcutta',
    );

    await createAccount(page, 'Old time zone name', 'Savings', '10');

    await expect(account(page, 'Old time zone name')).toContainText('10.00');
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
  await page.route('**/api/accounts', (route) => route.fulfill({ status: 500 }));

  await createAccount(page, 'Never saved', 'Cash');

  await expect(page.getByRole('alert')).toHaveText(
    "Your Account couldn't be saved. Check your connection and try again.",
  );
  await expect(page).toHaveURL('/accounts/new');
  await expect(page.getByLabel('Name')).toHaveValue('Never saved');
});

test('a User whose Account was saved without an answer finds it on the overview', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('link', { name: /^Create (an|your first) Account$/ }).click();
  await page.route('**/api/accounts', async (route) => {
    if (route.request().method() !== 'POST') return route.continue();
    await route.fetch();
    return route.abort();
  });

  await createAccount(page, 'Saved silently', 'Cash');
  await expect(page.getByRole('alert')).toContainText('may have been saved');
  await page.getByRole('link', { name: 'Cancel' }).click();

  await expect(account(page, 'Saved silently')).toBeVisible();
});

test('a User is told when the Accounts cannot be loaded, and can try again', async ({ page }) => {
  await page.goto('/accounts/new');
  // Enabled once the app runs in the browser. Before that, the server would load the overview, out of reach of `route`.
  await expect(page.getByRole('button', { name: 'Create Account' })).toBeEnabled();
  await page.route('**/api/accounts?**', (route) => route.abort());
  await page.getByRole('link', { name: 'Cancel' }).click();
  await expect(page.getByRole('alert')).toHaveText("Your Accounts couldn't be loaded.");

  await page.unroute('**/api/accounts?**');
  await page.getByRole('button', { name: 'Try again' }).click();

  await expect(page.getByRole('link', { name: /^Create (an|your first) Account$/ })).toBeVisible();
});

test('a User renames an Account and changes its type', async ({ page, browser }) => {
  await page.goto('/accounts/new');
  await createAccount(page, 'Walet', 'Checking');
  await account(page, 'Walet').getByRole('link').click();
  await page.getByRole('link', { name: 'Edit Account' }).click();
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
  await expect(page.getByRole('heading', { name: 'Wallet' })).toBeVisible();
  await page.getByRole('link', { name: 'Edit Account' }).click();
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
