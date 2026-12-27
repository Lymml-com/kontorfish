import { ApplicationInitStatus } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideTranslations, sharedTranslations } from '@kontorfish/shared/ui';
import { transactionsTranslations } from '../translations/transactions.translations';
import { OtherAccountView, PayeeField } from './payee-field';

const savings = { id: '2', name: 'Savings' };
const visa = { id: '3', name: 'Visa' };

describe('PayeeField', () => {
  beforeEach(() => {
    // jsdom doesn't lay anything out, so it has nothing to scroll.
    Element.prototype.scrollIntoView = vi.fn();
  });

  async function render(
    accounts: OtherAccountView[] = [savings, visa],
    saved: OtherAccountView | null = null,
    enteredEarly?: string,
  ) {
    TestBed.configureTestingModule({
      providers: [
        provideTranslations(
          () => 'en',
          sharedTranslations,
          transactionsTranslations,
        ),
      ],
    });
    await TestBed.inject(ApplicationInitStatus).donePromise;
    const fixture = TestBed.createComponent(PayeeField);
    fixture.componentRef.setInput('accounts', accounts);
    fixture.componentRef.setInput('saved', saved);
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
    };
  }

  it('suggests every Account for a saved payee until another text is typed', async () => {
    const { fixture, input, press, suggested, type, value } = await render();
    fixture.componentRef.setInput('initial', 'Corner shop');
    await fixture.whenStable();
    expect(input.value).toBe('Corner shop');

    await press('ArrowDown');
    expect(suggested()).toEqual(['Savings', 'Visa']);

    await type('vis');
    expect(suggested()).toEqual(['Visa']);
    await press('ArrowDown');
    await press('Enter');
    expect(value()).toEqual({ payee: '', otherAccountId: '3' });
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

  it("takes an Account's name for a payee as long as it isn't picked", async () => {
    const { type, value, status } = await render();

    await type('Savings');

    expect(value()).toEqual({ payee: 'Savings' });
    expect(status()).toBe('');
  });

  it('has the picked Account instead of a payee, until something is typed', async () => {
    const { input, type, click, value, status, suggested } = await render();
    await type('sav');

    await click(0);
    expect(input.value).toBe('Savings');
    expect(value()).toEqual({ payee: '', otherAccountId: '2' });
    expect(status()).toContain('“Savings”');
    expect(suggested()).toEqual([]);

    await type('Savings bank');
    expect(value()).toEqual({ payee: 'Savings bank' });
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
    expect(value()).toEqual({ payee: '', otherAccountId: '3' });
  });

  it('leaves Enter to the form if no suggestion is active', async () => {
    const { type, press, value } = await render();
    await type('sav');

    expect(await press('Enter')).toBe(false);
    expect(value()).toEqual({ payee: 'sav' });
  });

  it('leaves the keys to an input method that is composing', async () => {
    const { press, active } = await render();

    expect(await press('ArrowDown', { isComposing: true })).toBe(false);
    expect(active()).toBeUndefined();
  });

  it('is emptied when the picked Account is no longer offered', async () => {
    const { input, press, offer, value } = await render();
    await press('ArrowDown');
    await press('Enter');

    await offer([visa]);

    expect(input.value).toBe('');
    expect(value()).toEqual({ payee: '' });
  });

  it('starts with the Account that was saved and says what replacing it does', async () => {
    const { input, click, press, type, value, status } = await render(
      [savings, visa],
      savings,
    );

    expect(input.value).toBe('Savings');
    expect(value()).toEqual({ payee: '', otherAccountId: '2' });
    expect(status()).toContain('also changes the transaction in “Savings”');

    await press('ArrowDown');
    await click(1);
    expect(value()).toEqual({ payee: '', otherAccountId: '3' });
    expect(status()).toContain('the transaction in “Savings” moves to “Visa”');

    await type('Bank');
    expect(value()).toEqual({ payee: 'Bank' });
    expect(status()).toContain('deletes the transaction in “Savings”');
    await type('');
    expect(value()).toEqual({ payee: '' });
    expect(status()).toContain('deletes the transaction in “Savings”');

    await press('ArrowDown');
    await press('Enter');
    expect(status()).toContain('also changes the transaction in “Savings”');
  });

  it('takes what was entered over the saved Account before the app ran in the browser', async () => {
    const { value } = await render([savings, visa], savings, 'Bank');

    expect(value()).toEqual({ payee: 'Bank' });
  });

  it('is an ordinary text field without Accounts', async () => {
    const { input, type, press, value } = await render([]);

    await type('Shop');

    expect(input.hasAttribute('role')).toBe(false);
    expect(await press('ArrowDown')).toBe(false);
    expect(value()).toEqual({ payee: 'Shop' });
  });
});
