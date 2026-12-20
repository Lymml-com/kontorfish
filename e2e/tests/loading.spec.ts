import { expect, Page, test } from '@playwright/test';

/** Every status the page has shown so far, such as "Loading…". */
const shownStatuses = (page: Page) => page.evaluate(() => (window as unknown as { shown: string[] }).shown);

test('pages keep the content they were rendered with while the app starts', async ({ page }) => {
  const created = await page.request.post('/api/accounts', {
    data: { name: 'Loaded', type: 'cash', currency: 'EUR', startingBalance: null },
  });
  expect(created.ok()).toBe(true);
  const { id } = await created.json();
  await page.addInitScript(() => {
    const shown = ((window as unknown as { shown: string[] }).shown = []) as string[];
    new MutationObserver(() => {
      for (const status of document.querySelectorAll('[role=status]')) shown.push(status.textContent.trim());
    }).observe(document, { childList: true, characterData: true, subtree: true });
  });

  for (const path of ['/', `/accounts/${id}/edit`]) {
    await page.goto(path);
    await page.waitForLoadState('networkidle');
    expect(await shownStatuses(page), path).toEqual([]);
  }
  await page.goto('/health');
  await expect(page.getByRole('button', { name: 'Check again' })).toBeEnabled();
  await page.waitForLoadState('networkidle');
  expect(new Set(await shownStatuses(page))).toEqual(new Set(['Healthy']));
});
