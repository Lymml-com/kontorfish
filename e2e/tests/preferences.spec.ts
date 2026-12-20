import { expect, Page, test } from '@playwright/test';
import { firstUserSession, signedInUser, signIn } from '../first-user';

const automatic = {
  language: 'automatic',
  numberFormat: 'automatic',
  currencyPosition: 'automatic',
  currencyDisplay: 'automatic',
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

  await page.addInitScript(() => {
    const shown = ((window as unknown as { shown: string[] }).shown = []) as string[];
    new MutationObserver(() => {
      for (const text of document.querySelectorAll('h2, p, a, label, option, button')) shown.push(text.textContent.trim());
    }).observe(document, { childList: true, characterData: true, subtree: true });
  });
  await page.goto('/user/preferences');
  await expect(page.getByRole('button', { name: 'Speichern' })).toBeEnabled();
  await expect(signedInUser(page)).toBeVisible();
  const texts = await rendered.locator('h2, p, a, label, option, button').allTextContents();
  const shown = await page.evaluate(() => (window as unknown as { shown: string[] }).shown);
  expect(new Set(shown)).toEqual(new Set(texts.map((text) => text.trim())));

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
