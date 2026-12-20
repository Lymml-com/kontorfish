import { expect, test } from '@playwright/test';
import { recordShownTexts } from '../shown-texts';

test('pages keep the content they were rendered with while the app starts', async ({ page }) => {
  const created = await page.request.post('/api/accounts', {
    data: { name: 'Loaded', type: 'cash', currency: 'EUR', startingBalance: null },
  });
  expect(created.ok()).toBe(true);
  const { id } = await created.json();
  // Such as "Loading…".
  const shownStatuses = await recordShownTexts(page, '[role=status]');

  for (const path of ['/', `/accounts/${id}/edit`]) {
    await page.goto(path);
    await page.waitForLoadState('networkidle');
    expect(await shownStatuses(), path).toEqual(new Set());
  }
  await page.goto('/health');
  await expect(page.getByRole('button', { name: 'Check again' })).toBeEnabled();
  await page.waitForLoadState('networkidle');
  expect(await shownStatuses()).toEqual(new Set(['Healthy']));
});
