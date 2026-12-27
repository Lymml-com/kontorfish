import { expect, Page, test } from '@playwright/test';

/** Creates an Account in euros through the API and returns its page's address. */
async function createAccount(page: Page, name: string, startingBalance = 0): Promise<string> {
  const response = await page.request.post('/api/accounts', {
    data: {
      name,
      type: 'checking',
      currency: 'EUR',
      startingBalance: { amount: startingBalance, timeZone: 'UTC' },
    },
  });
  expect(response.status()).toBe(201);
  return `/accounts/${(await response.json()).id}`;
}

const balances = (page: Page) => page.getByRole('definition');

test('a User records a transfer, sees it in both Accounts and deletes it from the other one', async ({ page }) => {
  const checking = await createAccount(page, 'Transfer checking', 50000);
  const savings = await createAccount(page, 'Transfer savings', 10000);

  await page.goto(checking);
  await page.getByRole('link', { name: 'Record a transaction' }).click();
  await expect(page.getByRole('button', { name: 'Save' })).toBeEnabled();
  await page.getByLabel('Amount', { exact: true }).fill('200');
  await page.getByLabel('Title').fill('Savings plan');
  // Only with the keyboard.
  await page.getByLabel('Payee').pressSequentially('transfer sav');
  await expect(page.getByRole('listbox').getByRole('option')).toHaveText(['Transfer savings']);
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('Enter');
  await expect(page.getByRole('status')).toContainText('to “Transfer savings”');
  await page.keyboard.press('Enter');

  await expect(page).toHaveURL(checking);
  await expect(balances(page)).toHaveText(/^€\s300\.00$/);
  await expect(page.getByRole('row').filter({ hasText: 'Savings plan' })).toContainText(/→\sTransfer savings/);

  // The link leads to the other Account.
  await page.getByRole('link', { name: 'Transfer savings' }).click();
  await expect(page).toHaveURL(savings);
  await expect(balances(page)).toHaveText(/^€\s300\.00$/);
  await expect(page.getByRole('row').filter({ hasText: 'Savings plan' })).toContainText(/←\sTransfer checking/);

  await page.getByRole('link', { name: 'Savings plan' }).click();
  await expect(page.getByRole('heading', { name: 'Transfer', exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Delete transfer' }).click();
  const question = page.getByRole('dialog', { name: 'Delete “Savings plan”?' });
  await expect(question).toContainText('“Transfer checking”');
  await expect(question).toContainText('“Transfer savings”');
  await question.getByRole('button', { name: 'Delete', exact: true }).click();

  await expect(page).toHaveURL(savings);
  await expect(balances(page)).toHaveText(/^€\s100\.00$/);
  await expect(page.getByRole('row').filter({ hasText: 'Savings plan' })).toHaveCount(0);
  await page.goto(checking);
  await expect(balances(page)).toHaveText(/^€\s500\.00$/);
  await expect(page.getByRole('row').filter({ hasText: 'Savings plan' })).toHaveCount(0);
});

test('a User is warned that a transfer is before the start of the other Account', async ({ page }) => {
  const from = await createAccount(page, 'Early transfer');
  const to = await createAccount(page, 'Late transfer', 10000);
  await page.goto(`${from}/transactions/new`);
  await expect(page.getByRole('button', { name: 'Save' })).toBeEnabled();
  await page.getByLabel('Date').fill('2026-12-01');
  await page.getByLabel('Amount', { exact: true }).fill('30');
  await page.getByLabel('Title').fill('Forgotten');
  await page.getByLabel('Payee').click();
  await page.getByRole('listbox').getByRole('option', { name: 'Late transfer' }).click();
  await page.getByRole('button', { name: 'Save' }).click();

  const warning = page.getByRole('dialog', { name: 'Save it before the Account starts?' });
  await expect(warning).toContainText(/“Late transfer” starts on \d\d\/\d\d\/\d{4}\./);
  await warning.getByRole('button', { name: 'Save anyway' }).click();

  await expect(page).toHaveURL(from);
  await page.goto(to);
  await expect(balances(page)).toHaveText(/^€\s130\.00$/);
});
