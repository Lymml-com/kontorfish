import { Browser, BrowserContextOptions, expect, test } from '@playwright/test';
import { firstUserSession, signIn } from '../first-user';
import { recordShownTexts } from '../shown-texts';

const preferences = '/user/preferences';
const kiritimati = 'On this device, “Automatic” is Pacific/Kiritimati (UTC+14).';
const midway = 'On this device, “Automatic” is Pacific/Midway (UTC-11).';

/** Opens a page in a new browser and keeps every text it shows about the device's time zone while it loads. */
async function openBrowser(browser: Browser, options: BrowserContextOptions) {
  const context = await browser.newContext(options);
  const page = await context.newPage();
  const shownTexts = await recordShownTexts(page, '#preferences-timeZone-device');
  return { context, page, shownTexts, ofDevice: page.getByText('On this device') };
}

test("the server renders with the device's time zone from the first page after signing in, and follows it", async ({
  browser,
}) => {
  const first = await openBrowser(browser, {
    timezoneId: 'Pacific/Kiritimati',
    storageState: { cookies: [], origins: [] },
  });
  await first.page.goto(`/sign-in?returnTo=${encodeURIComponent(preferences)}`);
  await signIn(first.page);
  // Enabled once the app runs in the browser.
  await expect(first.page.getByRole('button', { name: 'Save' })).toBeEnabled();
  await first.page.waitForLoadState('networkidle');
  expect(await first.shownTexts()).toEqual(new Set([kiritimati]));
  const storageState = await first.context.storageState();
  await first.context.close();

  const rendered = await openBrowser(browser, { javaScriptEnabled: false, storageState });
  await rendered.page.goto(preferences);
  await expect(rendered.ofDevice).toHaveText(kiritimati);
  await rendered.context.close();

  const moved = await openBrowser(browser, { timezoneId: 'Pacific/Midway', storageState });
  await moved.page.goto(preferences);
  await expect(moved.ofDevice).toHaveText(midway);
  expect(await moved.shownTexts()).toEqual(new Set([kiritimati, midway]));
  await moved.page.reload();
  await expect(moved.page.getByRole('button', { name: 'Save' })).toBeEnabled();
  expect(await moved.shownTexts()).toEqual(new Set([midway]));
  await moved.context.close();
});

test('the server renders with UTC for a browser without the cookie', async ({ browser }) => {
  const { context, page, ofDevice } = await openBrowser(browser, {
    javaScriptEnabled: false,
    storageState: firstUserSession,
  });
  await context.clearCookies({ name: 'kontorfish-time-zone' });
  await page.goto(preferences);
  await expect(ofDevice).toHaveText('On this device, “Automatic” is UTC (UTC+0).');
  await context.close();
});
