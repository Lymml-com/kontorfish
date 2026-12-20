import { expect, Page, test } from '@playwright/test';
import { firstUserSession, signedInUser, signIn } from '../first-user';
import { recordShownTexts } from '../shown-texts';

const automatic = {
  language: 'automatic',
  numberFormat: 'automatic',
  currencyPosition: 'automatic',
  currencyDisplay: 'automatic',
  dateFormat: 'automatic',
  timeZone: 'automatic',
};

test.afterEach(async ({ request }) => {
  const reset = await request.put('/api/preferences', { data: automatic });
  expect(reset.ok()).toBe(true);
});

/** Saves another language and waits for the page in it. Each field and button has the name it has before. */
async function changeLanguage(page: Page, { field, option, button }: Record<'field' | 'option' | 'button', string>, heading: string) {
  await page.getByLabel(field).selectOption({ label: option });
  await page.getByRole('button', { name: button }).click();
  await expect(page.getByRole('heading', { name: heading })).toBeVisible();
  // Enabled once the app runs in the browser.
  await expect(page.locator('form button')).toBeEnabled();
}

test('a User switches from English to German and back, in every browser', async ({ page, browser }) => {
  await page.goto('/');
  await page.getByRole('link', { name: 'Preferences' }).click();
  await expect(page.getByLabel('Language')).toHaveValue('automatic');
  await expect(page.getByRole('option', { name: 'Automatic (English)' })).toBeAttached();

  await changeLanguage(page, { field: 'Language', option: 'Deutsch', button: 'Save' }, 'Einstellungen');
  await expect(page.locator('html')).toHaveAttribute('lang', 'de');
  await expect(page.getByLabel('Sprache')).toHaveValue('de');
  await expect(page.getByRole('option', { name: 'Automatisch (English)' })).toBeAttached();

  // A second session, which starts on an English sign-in page.
  const other = await browser.newContext({ locale: 'en-US', storageState: { cookies: [], origins: [] } });
  const otherPage = await other.newPage();
  await otherPage.goto('/sign-in?returnTo=%2Fuser%2Fpreferences');
  await signIn(otherPage);
  await expect(otherPage.getByRole('heading', { name: 'Einstellungen' })).toBeVisible();
  await otherPage.getByRole('button', { name: 'Abmelden' }).click();
  await expect(otherPage.getByRole('heading', { name: 'Sign in' })).toBeVisible();
  await other.close();

  await changeLanguage(page, { field: 'Sprache', option: 'English', button: 'Speichern' }, 'Preferences');
  await expect(page.locator('html')).toHaveAttribute('lang', 'en');
  await expect(page.getByLabel('Language')).toHaveValue('en');
});

test('pages come from the server in the chosen language, and no text changes while they load', async ({ page, browser }) => {
  await page.request.put('/api/preferences', { data: { ...automatic, language: 'de' } });
  const withoutJavaScript = await browser.newContext({ javaScriptEnabled: false, storageState: firstUserSession });
  const rendered = await withoutJavaScript.newPage();
  await rendered.goto('/user/preferences');
  await expect(rendered.locator('html')).toHaveAttribute('lang', 'de');
  await expect(rendered.getByRole('heading', { name: 'Einstellungen' })).toBeVisible();
  await expect(rendered.getByLabel('Sprache')).toHaveValue('de');

  const shownTexts = await recordShownTexts(page, 'h2, p, a, label, option, button');
  await page.goto('/user/preferences');
  await expect(page.getByRole('button', { name: 'Speichern' })).toBeEnabled();
  await expect(signedInUser(page)).toBeVisible();
  const texts = await rendered.locator('h2, p, a, label, option, button').allTextContents();
  // Only the browser knows the device's time zone.
  const ofDevice = await page.getByText('Auf diesem Gerät ist').innerText();
  expect(await shownTexts()).toEqual(new Set([...texts.map((text) => text.trim()), ofDevice]));

  await withoutJavaScript.close();
});

test('a User combines English with German numbers, and types and reads amounts in them', async ({ page, browser }) => {
  await page.goto('/user/preferences');
  const save = page.getByRole('button', { name: 'Save' });
  // Enabled once the app runs in the browser.
  await expect(save).toBeEnabled();
  const numberFormat = page.getByLabel('Number format');
  await expect(numberFormat.getByRole('option', { name: 'Automatic (1,234.56)' })).toBeAttached();
  await numberFormat.selectOption('1.234,56');
  await expect(page.getByText('Example amount:')).toContainText('€ 1.234,56');
  await Promise.all([page.waitForEvent('load'), save.click()]);
  await expect(numberFormat).toHaveValue('pointComma');

  await page.goto('/accounts/new');
  const create = page.getByRole('button', { name: 'Create Account' });
  await expect(create).toBeEnabled();
  await expect(page.getByLabel('Starting balance')).toHaveAccessibleDescription(/for example 1\.234,56/);
  await page.getByLabel('Name').fill('German numbers');
  await page.getByLabel('Starting balance').fill('9.876,54');
  await create.click();
  const row = (on: Page) => on.getByRole('row').filter({ hasText: 'German numbers' });
  await expect(row(page)).toContainText('€ 9.876,54');

  const withoutJavaScript = await browser.newContext({ javaScriptEnabled: false, storageState: firstUserSession });
  const rendered = await withoutJavaScript.newPage();
  await rendered.goto('/');
  await expect(rendered.locator('html')).toHaveAttribute('lang', 'en');
  await expect(row(rendered)).toContainText('€ 9.876,54');
  expect(await rendered.locator('main').innerText()).toBe(await page.locator('main').innerText());
  await withoutJavaScript.close();
});

test.describe('in a Swedish browser', () => {
  test.use({ locale: 'sv-SE' });

  test('dates look as usual there until a User chooses another format, also in pages from the server', async ({ page, browser }) => {
    const withoutJavaScript = await browser.newContext({
      locale: 'sv-SE',
      javaScriptEnabled: false,
      storageState: firstUserSession,
    });
    const rendered = await withoutJavaScript.newPage();
    const exampleDate = (on: Page) => on.getByText('Example date:');
    await rendered.goto('/user/preferences');
    await expect(exampleDate(rendered)).toContainText('2026-12-31');

    const shownTexts = await recordShownTexts(page, 'output');
    await page.goto('/user/preferences');
    const save = page.getByRole('button', { name: 'Save' });
    // Enabled once the app runs in the browser.
    await expect(save).toBeEnabled();
    const dateFormat = page.getByLabel('Date format');
    await expect(dateFormat).toHaveValue('automatic');
    await expect(dateFormat.getByRole('option', { name: 'Automatic (2026-12-31)' })).toBeAttached();
    const texts = await rendered.locator('output').allTextContents();
    expect(await shownTexts()).toEqual(new Set(texts.map((text) => text.trim())));

    await dateFormat.selectOption('12/31/2026');
    await expect(exampleDate(page)).toContainText('12/31/2026');
    await Promise.all([page.waitForEvent('load'), save.click()]);
    await expect(dateFormat).toHaveValue('monthDayYearSlash');
    await expect(save).toBeEnabled();
    const textsOnceSaved = await shownTexts();
    expect(textsOnceSaved).toContain('12/31/2026');
    expect(textsOnceSaved).not.toContain('2026-12-31');

    await rendered.reload();
    await expect(exampleDate(rendered)).toContainText('12/31/2026');
    await withoutJavaScript.close();
  });
});

test.describe('on a device in Lagos', () => {
  test.use({ timezoneId: 'Africa/Lagos' });

  test('a User chooses another time zone, which then decides the day of a starting balance', async ({ page, browser }) => {
    const problems: string[] = [];
    page.on('pageerror', (error) => problems.push(error.message));
    page.on('console', (message) => {
      if (message.type() === 'error') problems.push(message.text());
    });
    await page.goto('/user/preferences');
    const save = page.getByRole('button', { name: 'Save' });
    // Enabled once the app runs in the browser.
    await expect(save).toBeEnabled();
    const timeZone = page.getByLabel('Time zone');
    await expect(timeZone).toHaveValue('');
    await expect(timeZone).toHaveAccessibleDescription(/On this device, “Automatic” is Africa\/Lagos \(UTC\+1\)\./);
    expect(problems).toEqual([]);

    await page.getByLabel('Number format').selectOption('1.234,56');
    await timeZone.fill('Tokyo');
    await save.click();
    await expect(page.getByRole('alert')).toContainText("Kontorfish doesn't know this time zone.");
    await expect(page.getByLabel('Number format')).toHaveValue('pointComma');

    await timeZone.fill('Asia/Tokyo (UTC+9)');
    await Promise.all([page.waitForEvent('load'), save.click()]);
    await expect(timeZone).toHaveValue('Asia/Tokyo (UTC+9)');
    const withoutJavaScript = await browser.newContext({ javaScriptEnabled: false, storageState: firstUserSession });
    const rendered = await withoutJavaScript.newPage();
    await rendered.goto('/user/preferences');
    await expect(rendered.getByLabel('Time zone')).toHaveValue('Asia/Tokyo (UTC+9)');
    await expect(rendered.getByText('On this device')).toHaveCount(0);
    await withoutJavaScript.close();

    await page.goto('/accounts/new');
    const create = page.getByRole('button', { name: 'Create Account' });
    await expect(create).toBeEnabled();
    await page.route('**/api/accounts', (route) => route.abort());
    const request = page.waitForRequest((sent) => sent.method() === 'POST');
    await page.getByLabel('Name').fill('Never saved');
    await page.getByLabel('Starting balance').fill('5');
    await create.click();
    expect((await request).postDataJSON()).toMatchObject({ startingBalance: { amount: 500, timeZone: 'Asia/Tokyo' } });
  });
});
