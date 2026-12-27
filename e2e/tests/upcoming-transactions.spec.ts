import { Browser, BrowserContextOptions, expect, Page, test } from '@playwright/test';
import { firstUserSession } from '../first-user';
import { recordShownTexts } from '../shown-texts';

// Both have the same offset from UTC all year. Midway is 25 hours behind, so the two are never on the same day.
const kiritimati = 'Pacific/Kiritimati';
const midway = 'Pacific/Midway';
const cookieName = 'kontorfish-time-zone';

/** The day it is in Kiritimati, or that many days later. */
const dayInKiritimati = (daysAhead = 0) =>
  new Date(Date.now() + (14 + daysAhead * 24) * 60 * 60 * 1000).toISOString().slice(0, 10);

/** Creates an Account with € 100.00 and an expense of € 30.00 that counts from today in Kiritimati. */
async function createAccount(page: Page, name: string): Promise<string> {
  const created = await page.request.post('/api/accounts', {
    data: { name, type: 'checking', currency: 'EUR', startingBalance: null },
  });
  expect(created.status()).toBe(201);
  const address = `/accounts/${(await created.json()).id}`;
  for (const [title, amount, date] of [
    ['Salary', 10000, dayInKiritimati(-7)],
    ['Today in Kiritimati', -3000, dayInKiritimati()],
  ]) {
    const recorded = await page.request.post(`/api${address}/transactions`, {
      data: { title, amount, date, timeZone: kiritimati },
    });
    expect(recorded.status()).toBe(201);
  }
  return address;
}

const balances = (page: Page) => page.getByRole('definition');
const overviewRow = (page: Page, name: string) =>
  page.getByRole('row').filter({ has: page.getByRole('rowheader', { name, exact: true }) });

/** What both pages show about the Account on a device in this time zone. */
async function expectBalances(page: Page, address: string, name: string, timeZone: string): Promise<void> {
  const expected = timeZone === kiritimati ? [/^\s*€\s70\.00\s*$/] : [/^\s*€\s100\.00\s*$/, /^\s*€\s70\.00\s*$/];
  await page.goto(address);
  await expect(balances(page)).toHaveText(expected);
  const upcoming = page.getByRole('table', { name: 'Upcoming transactions' });
  await expect(upcoming.getByRole('rowheader')).toHaveText(
    timeZone === kiritimati ? [] : [/^\s*Today in Kiritimati\s*Unknown payee\s*$/],
  );
  await page.goto('/');
  // Another Account may have something upcoming, so that this one has an empty cell.
  const cells = overviewRow(page, name).getByRole('cell').filter({ hasText: '€' });
  await expect(cells).toHaveText(expected);
}

async function openBrowser(browser: Browser, options: BrowserContextOptions): Promise<Page> {
  const context = await browser.newContext(options);
  return context.newPage();
}

for (const timeZone of [kiritimati, midway]) {
  test(`a device in ${timeZone} shows the balances of its day from the first moment, also without JavaScript`, async ({
    page,
    browser,
  }) => {
    const name = `Today in ${timeZone}`;
    const address = await createAccount(page, name);
    const inBrowser = await openBrowser(browser, { timezoneId: timeZone, storageState: firstUserSession });
    // Sets the cookie.
    await inBrowser.goto('/health');
    await expect(inBrowser.getByRole('button', { name: 'Check again' })).toBeEnabled();
    const requests: string[] = [];
    inBrowser.on('request', (request) => requests.push(new URL(request.url()).pathname));
    const shownTexts = await recordShownTexts(inBrowser, '[role=status], dd, tfoot');

    for (const path of [address, '/']) {
      await inBrowser.goto(path);
      await inBrowser.waitForLoadState('networkidle');
      const final = await inBrowser.locator('[role=status], dd, tfoot').allTextContents();
      expect(await shownTexts(), path).toEqual(new Set(final.map((text) => text.trim())));
    }
    expect(requests.filter((path) => path.startsWith('/api/accounts'))).toEqual([]);
    await expectBalances(inBrowser, address, name, timeZone);

    const rendered = await openBrowser(browser, {
      javaScriptEnabled: false,
      storageState: await inBrowser.context().storageState(),
    });
    await expectBalances(rendered, address, name, timeZone);
    await inBrowser.context().close();
    await rendered.context().close();
  });
}

test('the balances are loaded again if the time zone of the device has changed', async ({ page, browser }) => {
  const address = await createAccount(page, 'Travelling');
  const before = await openBrowser(browser, { timezoneId: kiritimati, storageState: firstUserSession });
  await before.goto(address);
  await expect(balances(before)).toHaveText([/^€\s70\.00$/]);
  const storageState = await before.context().storageState();
  await before.context().close();

  for (const path of [address, '/']) {
    const after = await openBrowser(browser, { timezoneId: midway, storageState });
    await after.goto(path);
    const shown = path === '/' ? overviewRow(after, 'Travelling').getByRole('cell').filter({ hasText: '€' }) : balances(after);
    await expect(shown).toHaveText([/^\s*€\s100\.00\s*$/, /^\s*€\s70\.00\s*$/]);
    await after.context().close();
  }
});

test('both pages still show the balances if the cookie names a time zone the API does not know', async ({
  page,
  browser,
}) => {
  const address = await createAccount(page, 'Tampered');
  const rendered = await openBrowser(browser, { javaScriptEnabled: false, storageState: firstUserSession });
  // Node knows the last two, but they aren't IANA names: the web server uses UTC for them, as the API does.
  for (const timeZone of ['Mars/Olympus_Mons', '%E0%A4%A', 'PST', 'SystemV/EST5']) {
    await rendered.context().addCookies([{ name: cookieName, value: timeZone, url: test.info().project.use.baseURL }]);
    await rendered.goto(address);
    await expect(balances(rendered).last(), timeZone).toHaveText(/^€\s70\.00$/);
    await rendered.goto('/');
    await expect(overviewRow(rendered, 'Tampered'), timeZone).toContainText(/€\s70\.00/);
  }
  await rendered.context().close();
});

test('a User records an upcoming transaction, which only the projected balance counts', async ({ page }) => {
  const address = await createAccount(page, 'Planning ahead');
  await page.goto(`${address}/transactions/new`);
  const save = page.getByRole('button', { name: 'Save' });
  // Enabled once the app runs in the browser.
  await expect(save).toBeEnabled();
  await page.getByLabel('Amount', { exact: true }).fill('20');
  await page.getByLabel('Title').fill('Too far ahead');
  await page.getByLabel('Date').fill(`${new Date().getUTCFullYear() + 11}-12-31`);
  await save.click();
  await expect(page.getByRole('alert')).toContainText("The date can't be after");

  await page.getByLabel('Title').fill('Next week');
  await page.getByLabel('Date').fill(dayInKiritimati(7));
  await save.click();

  await expect(page).toHaveURL(address);
  const upcoming = page.getByRole('table', { name: 'Upcoming transactions' });
  await expect(upcoming.getByRole('rowheader').last()).toHaveText(/^\s*Next week\s*Unknown payee\s*$/);
  await expect(balances(page).last()).toHaveText(/^€\s50\.00$/);
  await expect(page.getByRole('term')).toHaveText(['Balance', 'Projected balance']);
});
