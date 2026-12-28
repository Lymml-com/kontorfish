import { ApplicationInitStatus } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { sharedTranslations } from '../translations/shared.translations';
import { provideTranslations } from '../translations/translations';
import { OtherAccountView, PayeeField, PayeeView } from './payee-field';

const savings = { id: '2', name: 'Savings' };
const visa = { id: '3', name: 'Visa' };

const payeesNamed = (names: string[]) =>
  names.map((name) => ({ id: `payee ${name}`, name }));

describe('PayeeField', () => {
  beforeEach(() => {
    // jsdom doesn't lay anything out, so it has nothing to scroll.
    Element.prototype.scrollIntoView = vi.fn();
  });

  async function render(
    accounts: OtherAccountView[] = [savings, visa],
    saved: OtherAccountView | null = null,
    enteredEarly?: string,
    initial: PayeeView | null = null,
  ) {
    TestBed.configureTestingModule({
      providers: [provideTranslations(() => 'en', sharedTranslations)],
    });
    await TestBed.inject(ApplicationInitStatus).donePromise;
    const fixture = TestBed.createComponent(PayeeField);
    fixture.componentRef.setInput('accounts', accounts);
    fixture.componentRef.setInput('saved', saved);
    fixture.componentRef.setInput('initial', initial);
    const element: HTMLElement = fixture.nativeElement;
    const input = element.querySelector('input') as HTMLInputElement;
    if (enteredEarly !== undefined) input.value = enteredEarly;
    await fixture.whenStable();
    const options = () => [
      ...element.querySelectorAll<HTMLElement>('[role=option]'),
    ];
    return {
      fixture,
      input,
      value: () => fixture.componentInstance.value(),
      /** The name of the entered Account, for which the form has a hint. */
      account: () => fixture.componentInstance.account()?.name,
      suggested: () => options().map(({ textContent }) => textContent?.trim()),
      active: () =>
        options()
          .find(({ id }) => id === input.getAttribute('aria-activedescendant'))
          ?.textContent?.trim(),
      status: () => element.querySelector('[role=status]')?.textContent?.trim(),
      type: async (text: string) => {
        input.value = text;
        input.dispatchEvent(new Event('input'));
        await fixture.whenStable();
      },
      /** Resolves to whether the field used the key, so that the browser doesn't. */
      press: async (key: string, init: KeyboardEventInit = {}) => {
        const event = new KeyboardEvent('keydown', {
          key,
          cancelable: true,
          ...init,
        });
        input.dispatchEvent(event);
        await fixture.whenStable();
        return event.defaultPrevented;
      },
      click: async (position: number) => {
        options()[position].click();
        await fixture.whenStable();
      },
      offer: async (offered: OtherAccountView[]) => {
        fixture.componentRef.setInput('accounts', offered);
        await fixture.whenStable();
      },
      /** Sets the Workspace's payees, or `null` if they aren't loaded. */
      know: async (names: string[] | null) => {
        fixture.componentRef.setInput('payees', names && payeesNamed(names));
        await fixture.whenStable();
      },
    };
  }

  it('suggests every Account for a saved payee until another text is typed', async () => {
    const { fixture, input, press, suggested, type, value } = await render();
    fixture.componentRef.setInput('initial', {
      id: 'saved',
      name: 'Corner shop',
    });
    await fixture.whenStable();
    expect(input.value).toBe('Corner shop');

    await press('ArrowDown');
    expect(suggested()).toEqual(['Savings', 'Visa']);

    await type('vis');
    expect(suggested()).toEqual(['Visa']);
    await press('ArrowDown');
    await press('Enter');
    expect(value()).toEqual({ otherAccountId: '3' });
  });

  it('suggests the Accounts whose name contains the text, in any case', async () => {
    const { type, suggested } = await render();

    await type('SA');
    expect(suggested()).toEqual(['Savings', 'Visa']);
    await type('sav');
    expect(suggested()).toEqual(['Savings']);
    await type('Shop');
    expect(suggested()).toEqual([]);
  });

  it.each(['Savings', 'sAVINGS', '  savings '])(
    'takes the typed name "%s" for the Account, until the User types on',
    async (name) => {
      const { type, value, status, account } = await render();

      await type(name);
      expect(value()).toEqual({ otherAccountId: '2' });
      expect(account()).toBe('Savings');

      await type(`${name} bank`);
      expect(value()).toEqual({ payeeName: `${name} bank` });
      expect(status()).toBe('');
    },
  );

  it('ignores the same surrounding characters as the API', async () => {
    const { know, type, value, status, suggested } = await render();
    await know(['Rewe']);

    // .NET's Trim keeps a byte order mark, unlike JavaScript's, so it makes another name.
    await type('\uFEFFRewe');
    expect(status()).toBe('This is a new payee.');
    await type('Savings\uFEFF');
    expect(value()).toEqual({ payeeName: 'Savings\uFEFF' });

    // The other way around for U+0085, a line break.
    await type('\u0085 rewe\u0085');
    expect(status()).toBe('This payee already exists.');
    await type('\u0085savings');
    expect(value()).toEqual({ otherAccountId: '2' });
    await type('\u0085');
    expect(status()).toBe('');
    expect(suggested()).toEqual([]);
  });

  it('still suggests only what contains the text once it is the name of an Account', async () => {
    const { type, suggested } = await render([
      savings,
      { id: '4', name: 'Savings bank' },
      visa,
    ]);

    await type('Savings');

    expect(suggested()).toEqual(['Savings', 'Savings bank']);
  });

  it('keeps a saved payee with the name of an Account until the User changes it', async () => {
    const { input, press, offer, type, value, status } = await render(
      [savings, visa],
      null,
      undefined,
      { id: 'saved', name: 'Savings' },
    );
    expect(input.value).toBe('Savings');
    expect(value()).toEqual({ payeeId: 'saved' });

    // Looking at the suggestions or getting others changes nothing.
    await press('ArrowDown');
    await press('Escape');
    await offer([savings]);
    expect(value()).toEqual({ payeeId: 'saved' });
    expect(status()).toBe('');

    await type('savings');
    expect(value()).toEqual({ otherAccountId: '2' });
  });

  it('takes a typed name for an Account that is offered only later', async () => {
    const { type, offer, value, account } = await render([visa]);
    await type('Savings');
    expect(value()).toEqual({ payeeName: 'Savings' });

    await offer([savings, visa]);

    expect(value()).toEqual({ otherAccountId: '2' });
    expect(account()).toBe('Savings');
  });

  it('has the picked Account instead of a payee, until something is typed', async () => {
    const { input, type, click, value, status, account, suggested } =
      await render();
    await type('sav');

    await click(0);
    expect(input.value).toBe('Savings');
    expect(value()).toEqual({ otherAccountId: '2' });
    expect(account()).toBe('Savings');
    expect(suggested()).toEqual([]);

    await type('Savings bank');
    expect(value()).toEqual({ payeeName: 'Savings bank' });
    expect(status()).toBe('');
  });

  it('goes around the suggestions with the arrow keys and picks one with Enter', async () => {
    const { press, active, value } = await render();

    await press('ArrowDown');
    expect(active()).toBe('Savings');
    await press('ArrowUp');
    expect(active()).toBe('Visa');
    await press('ArrowDown');
    expect(active()).toBe('Savings');
    await press('Escape');
    await press('ArrowUp');
    expect(active()).toBe('Visa');

    expect(await press('Enter')).toBe(true);
    expect(value()).toEqual({ otherAccountId: '3' });
  });

  it('leaves Enter to the form if no suggestion is active', async () => {
    const { type, press, value } = await render();
    await type('sav');

    expect(await press('Enter')).toBe(false);
    expect(value()).toEqual({ payeeName: 'sav' });
  });

  it('leaves the keys to an input method that is composing', async () => {
    const { press, active } = await render();

    expect(await press('ArrowDown', { isComposing: true })).toBe(false);
    expect(active()).toBeUndefined();
  });

  it.each(['picked', 'typed'])(
    'is emptied when the %s Account is no longer offered',
    async (how) => {
      const { input, press, type, offer, value } = await render();
      if (how === 'typed') {
        await type('Savings');
      } else {
        await press('ArrowDown');
        await press('Enter');
      }

      await offer([visa]);

      expect(input.value).toBe('');
      expect(value()).toEqual({});
    },
  );

  it('starts with the Account that was saved and follows what replaces it', async () => {
    const { input, click, press, type, value, account } = await render(
      [savings, visa],
      savings,
    );

    expect(input.value).toBe('Savings');
    expect(value()).toEqual({ otherAccountId: '2' });
    expect(account()).toBe('Savings');

    await press('ArrowDown');
    await click(1);
    expect(value()).toEqual({ otherAccountId: '3' });
    expect(account()).toBe('Visa');

    await type('Bank');
    expect(value()).toEqual({ payeeName: 'Bank' });
    expect(account()).toBeUndefined();
    await type('');
    expect(value()).toEqual({});
    expect(account()).toBeUndefined();

    await type('visa');
    expect(value()).toEqual({ otherAccountId: '3' });
    expect(account()).toBe('Visa');
    await type('savings');
    expect(value()).toEqual({ otherAccountId: '2' });
    expect(account()).toBe('Savings');
    await type('');

    await press('ArrowDown');
    await press('Enter');
    expect(account()).toBe('Savings');
  });

  it('takes what was entered over the saved Account before the app ran in the browser', async () => {
    const { value } = await render([savings, visa], savings, 'Bank');

    expect(value()).toEqual({ payeeName: 'Bank' });
  });

  it("takes an Account's name that was entered before the app ran in the browser for the Account", async () => {
    const added = await render([savings, visa], null, 'savings');
    expect(added.value()).toEqual({ otherAccountId: '2' });
    expect(added.account()).toBe('Savings');

    TestBed.resetTestingModule();
    const moved = await render([savings, visa], savings, 'Visa');
    expect(moved.value()).toEqual({ otherAccountId: '3' });
    expect(moved.account()).toBe('Visa');
  });

  it('is an ordinary text field without Accounts and payees', async () => {
    const { input, type, press, value } = await render([]);

    await type('Shop');

    expect(input.hasAttribute('role')).toBe(false);
    expect(await press('ArrowDown')).toBe(false);
    expect(value()).toEqual({ payeeName: 'Shop' });
  });

  it('suggests the 8 most recently used payees below the Accounts', async () => {
    const { know, press, suggested } = await render();
    const names = [...'ihgfedcba'].map((letter) => `Shop ${letter}`);
    await know(names);

    await press('ArrowDown');

    expect(suggested()).toEqual(['Savings', 'Visa', ...names.slice(0, 8)]);
  });

  it('puts payees that start with the text before those that contain it, each most recently used first', async () => {
    const { know, type, suggested } = await render([]);
    await know(['Old Bakery', 'BAKER', 'Doctor', 'My bakery', 'Bakery']);

    await type(' bak');
    expect(suggested()).toEqual(['BAKER', 'Bakery', 'Old Bakery', 'My bakery']);

    // The limit counts what matches, so that a rarely used one can be found.
    await know([...'abcdefgh'].map((x) => `${x} bak`).concat('Bakery'));
    expect(suggested()).toHaveLength(8);
    expect(suggested()[0]).toBe('Bakery');
  });

  it('closes the suggestions once the text is deleted, and then opens with the recent payees', async () => {
    const { know, type, press, suggested } = await render([]);
    await know(['Rewe', 'Bakery']);
    await type('bak');
    expect(suggested()).toEqual(['Bakery']);

    await type('');
    expect(suggested()).toEqual([]);
    await press('ArrowDown');
    expect(suggested()).toEqual(['Rewe', 'Bakery']);
  });

  it('keeps a picked payee with the name of an Account, unlike a typed one', async () => {
    const { know, type, click, offer, suggested, value, status } =
      await render();
    await know(['Savings', 'Rewe']);
    await type('savings');
    expect(suggested()).toEqual(['Savings', 'Savings']);
    expect(value()).toEqual({ otherAccountId: '2' });

    await click(1);
    expect(value()).toEqual({ payeeId: 'payee Savings' });
    expect(status()).toBe('This payee already exists.');
    // The transaction was moved to another Account.
    await offer([savings]);
    expect(value()).toEqual({ payeeId: 'payee Savings' });

    await type('Savings');
    expect(value()).toEqual({ otherAccountId: '2' });
  });

  it('goes through both groups with the arrow keys', async () => {
    const { know, press, active, value } = await render([savings]);
    await know(['Rewe', 'Bakery']);

    await press('ArrowDown');
    expect(active()).toBe('Savings');
    await press('ArrowDown');
    expect(active()).toBe('Rewe');
    await press('ArrowDown');
    await press('ArrowDown');
    expect(active()).toBe('Savings');
    await press('ArrowUp');
    expect(active()).toBe('Bakery');
    await press('Enter');

    expect(value()).toEqual({ payeeId: 'payee Bakery' });
  });

  it("accepts any text and still suggests the Accounts if the payees couldn't be loaded", async () => {
    const { know, press, suggested, type, value } = await render();
    await know(null);

    await press('ArrowDown');
    expect(suggested()).toEqual(['Savings', 'Visa']);
    await type('Rewe');
    expect(value()).toEqual({ payeeName: 'Rewe' });
  });

  it('says whether the payee exists only once the payees are loaded', async () => {
    const { know, offer, type, status, account } = await render(
      [savings],
      null,
      undefined,
      { id: 'payee Corner shop', name: 'Corner shop' },
    );
    expect(status()).toBe('');
    await know(['Corner shop']);
    expect(status()).toBe('This payee already exists.');

    await type('Visa');
    expect(status()).toBe('This is a new payee.');
    await know(null);
    expect(status()).toBe('');
    await know([]);
    await offer([savings, visa]);
    expect(account()).toBe('Visa');
    // The Account is no longer offered, which empties the field.
    await offer([savings]);
    expect(status()).toBe('');
  });

  it('says whether a payee exists that was entered before the app ran in the browser', async () => {
    const { know, status } = await render([savings], null, 'rewe');
    await know(['Rewe']);

    expect(status()).toBe('This payee already exists.');
  });

  it('sends the ID of a known payee that was typed, and otherwise the name', async () => {
    const { know, type, value } = await render();
    await type(' rEWE ');
    expect(value()).toEqual({ payeeName: ' rEWE ' });

    await know(['Rewe']);
    expect(value()).toEqual({ payeeId: 'payee Rewe' });
    await type('Rewe 2');
    expect(value()).toEqual({ payeeName: 'Rewe 2' });
    await type('  ');
    expect(value()).toEqual({});
  });

  it("sends the ID of a saved payee whose text is unchanged if the payees aren't loaded", async () => {
    const { type, value } = await render([savings], null, undefined, {
      id: 'saved',
      name: 'Rewe',
    });
    expect(value()).toEqual({ payeeId: 'saved' });

    await type('Rewe 2');
    expect(value()).toEqual({ payeeName: 'Rewe 2' });
    await type('Rewe');
    expect(value()).toEqual({ payeeId: 'saved' });
  });

  it('keeps the ID of a saved payee that was renamed since', async () => {
    const { know, value, status } = await render([], null, undefined, {
      id: 'payee Rewe Markt',
      name: 'Rewe',
    });
    await know(['Rewe Markt']);

    expect(value()).toEqual({ payeeId: 'payee Rewe Markt' });
    expect(status()).toBe('This payee already exists.');
  });

  it.each(['saved', 'picked'])(
    'counts the text of a %s payee as new once it is not among the payees any more',
    async (how) => {
      const { know, press, input, value, status } = await render(
        [],
        null,
        undefined,
        how === 'saved' ? { id: 'payee Rewe', name: 'Rewe' } : null,
      );
      await know(['Rewe']);
      if (how === 'picked') {
        await press('ArrowDown');
        await press('Enter');
      }
      expect(value()).toEqual({ payeeId: 'payee Rewe' });

      await know(['Bakery']);

      expect(input.value).toBe('Rewe');
      expect(value()).toEqual({ payeeName: 'Rewe' });
      expect(status()).toBe('This is a new payee.');
    },
  );

  it.each(['saved', 'picked', 'typed'])(
    'never uses the ID of a %s payee again once it was rejected, whether or not the payees are loaded',
    async (how) => {
      const rewe = { id: 'payee Rewe', name: 'Rewe' };
      const { fixture, know, press, type, value, status } = await render(
        [],
        null,
        undefined,
        how === 'saved' ? rewe : null,
      );
      await know(['Rewe']);
      if (how === 'picked') {
        await press('ArrowDown');
        await press('Enter');
      }
      if (how === 'typed') await type('Rewe');
      expect(value()).toEqual({ payeeId: 'payee Rewe' });

      fixture.componentRef.setInput('errors', [
        { reason: 'unknownPayee', payeeId: 'payee Rewe' },
      ]);
      fixture.componentRef.setInput('payees', null);
      await fixture.whenStable();
      expect(value()).toEqual({ payeeName: 'Rewe' });
      expect(status()).toBe('This is a new payee.');

      // Saved again, but rejected for another reason.
      fixture.componentRef.setInput('errors', [{ reason: 'notSaved' }]);
      await type('Rewe 2');
      await type('Rewe');
      expect(value()).toEqual({ payeeName: 'Rewe' });

      await know(['Rewe']);
      expect(value()).toEqual({ payeeName: 'Rewe' });
      expect(status()).toBe('This is a new payee.');
    },
  );

  it('shows why the payee was rejected until another one is entered', async () => {
    const { fixture, input, type } = await render([], null, undefined, {
      id: 'saved',
      name: 'Rewe',
    });
    const alert = () =>
      fixture.nativeElement.querySelector('[role=alert]')?.textContent;
    fixture.componentRef.setInput('errors', [
      { reason: 'unknownPayee', payeeId: 'saved' },
    ]);
    await fixture.whenStable();
    expect(alert()).toContain("This payee doesn't exist any more.");
    expect(input.getAttribute('aria-invalid')).toBe('true');

    await type('Bakery');
    expect(alert()).toBeUndefined();
    expect(input.hasAttribute('aria-invalid')).toBe(false);
  });
});
