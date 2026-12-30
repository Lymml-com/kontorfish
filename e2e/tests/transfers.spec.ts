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
  await expect(page.getByRole('definition').filter({ hasText: 'Transfer checking' })).toBeVisible();

  // Each side leads to the other one.
  const otherSide = page.getByRole('region', { name: 'Transaction in the other Account' });
  const address = page.url();
  await otherSide.getByRole('link', { name: 'Savings plan' }).click();
  await expect(otherSide).toContainText('Transfer savings');
  await expect(page).not.toHaveURL(address);
  await otherSide.getByRole('link', { name: 'Savings plan' }).click();
  await expect(otherSide).toContainText('Transfer checking');
  await expect(page).toHaveURL(address);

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

test('a User makes a transfer by typing the name of an Account', async ({ page }) => {
  const checking = await createAccount(page, 'Typed checking', 50000);
  const savings = await createAccount(page, 'Typed savings', 10000);

  await page.goto(`${checking}/transactions/new`);
  await expect(page.getByRole('button', { name: 'Save' })).toBeEnabled();
  await page.getByLabel('Amount', { exact: true }).fill('200');
  await page.getByLabel('Title').fill('Typed plan');
  const payee = page.getByLabel('Payee');
  await payee.pressSequentially('typed savings');
  await expect(page.getByRole('status')).toContainText('to “Typed savings”');
  await payee.pressSequentially(' bank');
  await expect(page.getByRole('status')).toHaveText('This is a new payee.');
  await payee.fill('typed savings');
  await payee.press('Enter');

  await expect(page).toHaveURL(checking);
  await expect(balances(page)).toHaveText(/^€\s300\.00$/);
  await expect(page.getByRole('row').filter({ hasText: 'Typed plan' })).toContainText(/→\sTyped savings/);
  await page.goto(savings);
  await expect(balances(page)).toHaveText(/^€\s300\.00$/);
  await expect(page.getByRole('row').filter({ hasText: 'Typed plan' })).toContainText(/←\sTyped checking/);
});

test('a User edits a transfer from either Account', async ({ page }) => {
  const checking = await createAccount(page, 'Edited checking', 50000);
  const savings = await createAccount(page, 'Edited savings', 10000);
  const recorded = await page.request.post(`/api${checking}/transactions`, {
    data: {
      amount: -20000,
      date: new Date().toISOString().slice(0, 10),
      title: 'Monthly plan',
      otherAccountId: savings.split('/').at(-1),
      timeZone: 'UTC',
      acceptBeforeStart: true,
    },
  });
  expect(recorded.status()).toBe(201);

  // A new amount changes both sides, a new title only this one.
  await page.goto(savings);
  await page.getByRole('link', { name: 'Monthly plan' }).click();
  await page.getByRole('link', { name: 'Edit transfer' }).click();
  await expect(page.getByRole('heading', { name: 'Edit transfer' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Save' })).toBeEnabled();
  await expect(page.getByLabel('Payee')).toHaveValue('Edited checking');
  await page.getByLabel('Amount', { exact: true }).fill('250');
  await page.getByLabel('Title').fill('From checking');
  await page.getByRole('button', { name: 'Save' }).click();
  await expect(page).toHaveURL(/\/transactions\/[^/]+$/);
  await expect(page.getByRole('heading', { name: 'From checking' })).toBeVisible();
  await page.getByRole('link', { name: 'Edited savings' }).click();
  await expect(page).toHaveURL(savings);
  await expect(balances(page)).toHaveText(/^€\s350\.00$/);
  await expect(page.getByRole('row').filter({ hasText: 'From checking' })).toBeVisible();

  // Income instead of an expense reverses both.
  await page.goto(checking);
  await expect(balances(page)).toHaveText(/^€\s250\.00$/);
  await page.getByRole('link', { name: 'Monthly plan' }).click();
  await page.getByRole('link', { name: 'Edit transfer' }).click();
  await expect(page.getByRole('button', { name: 'Save' })).toBeEnabled();
  await page.getByLabel('Income').check();
  await page.getByRole('button', { name: 'Save' }).click();
  await expect(page).toHaveURL(/\/transactions\/[^/]+$/);
  await page.getByRole('link', { name: 'Edited checking' }).click();
  await expect(page).toHaveURL(checking);
  await expect(balances(page)).toHaveText(/^€\s750\.00$/);
  await page.goto(savings);
  await expect(balances(page)).toHaveText(/^-€\s150\.00$/);
});

test('a User moves the other side of a transfer and then replaces it with a payee', async ({ page }) => {
  const checking = await createAccount(page, 'Changed checking', 50000);
  const savings = await createAccount(page, 'Changed savings', 10000);
  const visa = await createAccount(page, 'Changed visa');
  const recorded = await page.request.post(`/api${checking}/transactions`, {
    data: {
      amount: -20000,
      date: new Date().toISOString().slice(0, 10),
      title: 'Wrong Account',
      otherAccountId: savings.split('/').at(-1),
      timeZone: 'UTC',
      acceptBeforeStart: true,
    },
  });
  expect(recorded.status()).toBe(201);
  const open = async () => {
    await page.goto(checking);
    await page.getByRole('link', { name: 'Wrong Account' }).click();
    await page.getByRole('link', { name: 'Edit transfer' }).click();
    await expect(page.getByRole('button', { name: 'Save' })).toBeEnabled();
  };

  await open();
  await page.getByLabel('Payee').click();
  await page.getByRole('listbox').getByRole('option', { name: 'Changed visa' }).click();
  await page.getByRole('button', { name: 'Save' }).click();
  await expect(page).toHaveURL(/\/transactions\/[^/]+$/);
  await page.getByRole('link', { name: 'Changed checking' }).click();
  await expect(page).toHaveURL(checking);
  await expect(page.getByRole('row').filter({ hasText: 'Wrong Account' })).toContainText(/→\sChanged visa/);
  await page.goto(savings);
  await expect(balances(page)).toHaveText(/^€\s100\.00$/);
  await page.goto(visa);
  await expect(balances(page)).toHaveText(/^€\s200\.00$/);

  await open();
  await page.getByLabel('Payee').fill('Bank');
  await page.getByRole('button', { name: 'Save' }).click();
  const question = page.getByRole('dialog', {
    name: 'Delete the transaction in “Changed visa”?',
  });
  await question.getByRole('button', { name: 'Save and delete' }).click();
  await expect(page).toHaveURL(/\/transactions\/[^/]+$/);
  await expect(page.getByRole('definition').filter({ hasText: 'Bank' })).toBeVisible();
  await page.getByRole('link', { name: 'Changed checking' }).click();
  await expect(page).toHaveURL(checking);
  await expect(balances(page)).toHaveText(/^€\s300\.00$/);
  await expect(page.getByRole('row').filter({ hasText: 'Wrong Account' })).toContainText('Bank');
  await page.goto(visa);
  await expect(balances(page)).toHaveText(/^€\s0\.00$/);
});

test('a User turns a recorded expense into a transfer', async ({ page }) => {
  const checking = await createAccount(page, 'Turned checking', 50000);
  const savings = await createAccount(page, 'Turned savings', 10000);
  const recorded = await page.request.post(`/api${checking}/transactions`, {
    data: {
      amount: -20000,
      date: new Date().toISOString().slice(0, 10),
      title: 'Put aside',
      payeeName: 'Bank',
      timeZone: 'UTC',
      acceptBeforeStart: true,
    },
  });
  expect(recorded.status()).toBe(201);

  await page.goto(checking);
  await page.getByRole('link', { name: 'Put aside' }).click();
  await page.getByRole('link', { name: 'Edit transaction' }).click();
  await expect(page.getByRole('button', { name: 'Save' })).toBeEnabled();
  await expect(page.getByLabel('Payee')).toHaveValue('Bank');
  await page.getByLabel('Payee').click();
  await page.getByRole('listbox').getByRole('option', { name: 'Turned savings' }).click();
  await expect(page.getByRole('status')).toContainText('to “Turned savings”');
  await page.getByRole('button', { name: 'Save' }).click();
  await expect(page).toHaveURL(/\/transactions\/[^/]+$/);
  await page.getByRole('link', { name: 'Turned checking' }).click();

  await expect(page).toHaveURL(checking);
  await expect(balances(page)).toHaveText(/^€\s300\.00$/);
  await expect(page.getByRole('row').filter({ hasText: 'Put aside' })).toContainText(/→\sTurned savings/);
  await page.goto(savings);
  await expect(balances(page)).toHaveText(/^€\s300\.00$/);
  await expect(page.getByRole('row').filter({ hasText: 'Put aside' })).toContainText(/←\sTurned checking/);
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
