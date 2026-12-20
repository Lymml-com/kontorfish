import { Browser, expect, test } from '@playwright/test';
import { recordShownTexts } from '../shown-texts';

/** Opens the sign-in page in a German browser and keeps every text the page shows until the app runs. */
async function openSignIn(browser: Browser, { javaScriptEnabled }: { javaScriptEnabled: boolean }) {
  const context = await browser.newContext({
    javaScriptEnabled,
    locale: 'de-AT',
    storageState: { cookies: [], origins: [] },
  });
  const page = await context.newPage();
  const shownTexts = await recordShownTexts(page, 'h2, label, button');
  await page.goto('/sign-in');
  return { page, shownTexts };
}

test('a German browser gets the sign-in page in German, also without JavaScript', async ({ browser }) => {
  const { page: rendered } = await openSignIn(browser, { javaScriptEnabled: false });
  await expect(rendered.locator('html')).toHaveAttribute('lang', 'de');
  await expect(rendered.getByRole('heading', { name: 'Anmelden' })).toBeVisible();
  await expect(rendered.getByLabel('E-Mail-Adresse')).toBeVisible();

  const { page, shownTexts } = await openSignIn(browser, { javaScriptEnabled: true });
  // Enabled once the app runs in the browser.
  await expect(page.getByRole('button', { name: 'Anmelden' })).toBeEnabled();
  await expect(page.locator('html')).toHaveAttribute('lang', 'de');
  expect(await page.locator('main').innerText()).toBe(await rendered.locator('main').innerText());
  expect(await shownTexts()).toEqual(new Set(['Anmelden', 'E-Mail-Adresse', 'Passwort']));

  await rendered.context().close();
  await page.context().close();
});
