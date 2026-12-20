import { Browser, expect, test } from '@playwright/test';

/** Opens the sign-in page in a German browser and keeps every text the page shows until the app runs. */
async function openSignIn(browser: Browser, { javaScriptEnabled }: { javaScriptEnabled: boolean }) {
  const context = await browser.newContext({
    javaScriptEnabled,
    locale: 'de-AT',
    storageState: { cookies: [], origins: [] },
  });
  const page = await context.newPage();
  await page.addInitScript(() => {
    const shown = ((window as unknown as { shown: string[] }).shown = []) as string[];
    new MutationObserver(() => {
      for (const text of document.querySelectorAll('h2, label, button')) shown.push(text.textContent.trim());
    }).observe(document, { childList: true, characterData: true, subtree: true });
  });
  await page.goto('/sign-in');
  return page;
}

test('a German browser gets the sign-in page in German, also without JavaScript', async ({ browser }) => {
  const rendered = await openSignIn(browser, { javaScriptEnabled: false });
  await expect(rendered.locator('html')).toHaveAttribute('lang', 'de');
  await expect(rendered.getByRole('heading', { name: 'Anmelden' })).toBeVisible();
  await expect(rendered.getByLabel('E-Mail-Adresse')).toBeVisible();

  const page = await openSignIn(browser, { javaScriptEnabled: true });
  // Enabled once the app runs in the browser.
  await expect(page.getByRole('button', { name: 'Anmelden' })).toBeEnabled();
  await expect(page.locator('html')).toHaveAttribute('lang', 'de');
  expect(await page.locator('main').innerText()).toBe(await rendered.locator('main').innerText());
  const shown = await page.evaluate(() => (window as unknown as { shown: string[] }).shown);
  expect(new Set(shown)).toEqual(new Set(['Anmelden', 'E-Mail-Adresse', 'Passwort']));

  await rendered.context().close();
  await page.context().close();
});
