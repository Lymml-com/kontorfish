import { expect, Page, test } from '@playwright/test';

async function createAccount(page: Page, name: string): Promise<string> {
  const response = await page.request.post('/api/accounts', {
    data: { name, type: 'checking', currency: 'EUR', startingBalance: { amount: 0, timeZone: 'UTC' } },
  });
  expect(response.status()).toBe(201);
  return `/accounts/${(await response.json()).id}`;
}

async function record(page: Page, address: string, title: string, payee: string): Promise<void> {
  const response = await page.request.post(`/api${address}/transactions`, {
    data: { title, amount: -1000, date: '2026-12-01', payeeName: payee, timeZone: 'UTC' },
  });
  expect(response.status()).toBe(201);
}

/** Opens a payee's page from the list, goes on to its form and saves another name for it. */
async function rename(page: Page, from: string, to: string): Promise<void> {
  await page.getByRole('link', { name: from, exact: true }).click();
  await page.getByRole('link', { name: 'Edit payee' }).click();
  await expect(page.getByLabel('Name', { exact: true })).toHaveValue(from);
  await page.getByLabel('Name', { exact: true }).fill(to);
  await page.getByRole('button', { name: 'Save' }).click();
}

test('a User renames a payee and then merges it into the one that has the new name', async ({ page }) => {
  const address = await createAccount(page, 'Bakery visits');
  await record(page, address, 'Bread', 'Bakery Mill');
  await record(page, address, 'Rolls', 'Bakry');

  await page.goto('/payees');
  await rename(page, 'Bakry', 'Bakery Mill Lane');
  await expect(page).toHaveURL('/payees');
  await expect(page.getByRole('link', { name: 'Bakry', exact: true })).toHaveCount(0);

  await rename(page, 'Bakery Mill Lane', ' bakery mill ');
  const dialog = page.getByRole('dialog', { name: 'Merge “Bakery Mill Lane” into “Bakery Mill”?' });
  await expect(dialog).toContainText('1 transaction');
  await expect(dialog).toContainText("This can't be undone.");
  await dialog.getByRole('button', { name: 'Merge' }).click();

  await expect(page).toHaveURL('/payees');
  const kept = page.getByRole('row').filter({ has: page.getByRole('link', { name: 'Bakery Mill', exact: true }) });
  await expect(kept.getByRole('cell')).toHaveText(['2', '0']);
  await expect(page.getByRole('link', { name: 'Bakery Mill Lane' })).toHaveCount(0);

  await page.goto(address);
  const transaction = (title: string) => page.getByRole('row').filter({ hasText: title });
  await expect(transaction('Bread')).toContainText(/Bakery Mill(?! Lane)/);
  await expect(transaction('Rolls')).toContainText(/Bakery Mill(?! Lane)/);
});
