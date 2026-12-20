import { provideHttpClient } from '@angular/common/http';
import {
  HttpTestingController,
  provideHttpClientTesting,
} from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { accountsRoutes } from './accounts.routes';

const url = '/api/accounts';

describe('accountsRoutes', () => {
  async function open(path: string, openedAccount?: { id: string }) {
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideRouter(accountsRoutes),
      ],
    });
    const harness = await RouterTestingHarness.create(path);
    const http = TestBed.inject(HttpTestingController);
    const router = TestBed.inject(Router);
    http.expectOne(url).flush({ accounts: [] });
    if (openedAccount) {
      http.expectOne(`${url}/${openedAccount.id}`).flush(openedAccount);
    }
    const page = () => harness.fixture.nativeElement as HTMLElement;
    const submit = (name: string) => {
      (page().querySelector('input[name=name]') as HTMLInputElement).value =
        name;
      page()
        .querySelector('form')
        ?.dispatchEvent(new Event('submit', { cancelable: true }));
    };
    const settle = async () => {
      await harness.fixture.whenStable();
      harness.detectChanges();
    };
    await settle();
    return { http, router, page, submit, settle };
  }

  afterEach(() => TestBed.inject(HttpTestingController).verify());

  it('leads back to the overview, which shows the new Account', async () => {
    const { http, router, page, submit, settle } = await open('/accounts/new');

    submit('Wallet');
    http.expectOne({ method: 'POST', url }).flush({ id: '1' });
    await vi.waitFor(() => expect(router.url).toBe('/'));
    TestBed.tick();
    http.expectOne({ method: 'GET', url }).flush({
      accounts: [
        { id: '1', name: 'Wallet', type: 'cash', currency: 'EUR', balance: 0 },
      ],
    });
    await settle();

    expect(page().querySelector('tbody')?.textContent).toContain('Wallet');
  });

  it('stays on the form when the Account is rejected, and forgets why once it is opened again', async () => {
    const { http, router, page, submit, settle } = await open('/accounts/new');
    const alert = () => page().querySelector('[role=alert]')?.textContent;

    submit('');
    http
      .expectOne(url)
      .flush(
        { errors: { name: ['Enter a name.'] } },
        { status: 400, statusText: 'Bad Request' },
      );
    await settle();
    expect(router.url).toBe('/accounts/new');
    expect(alert()).toContain('Enter a name.');

    await router.navigateByUrl('/');
    await router.navigateByUrl('/accounts/new');
    await settle();
    expect(alert()).toBeUndefined();
  });

  it('leaves a User alone who has moved on while the Account was being saved', async () => {
    const { http, router, submit, settle } = await open('/accounts/new');
    submit('Wallet');
    await router.navigateByUrl('/');
    await router.navigateByUrl('/accounts/new');

    http.expectOne({ method: 'POST', url }).flush({ id: '1' });
    await vi.waitFor(() => {
      TestBed.tick();
      http.expectOne({ method: 'GET', url }).flush({ accounts: [] });
    });
    await settle();

    expect(router.url).toBe('/accounts/new');
  });

  describe('editing an Account', () => {
    const wallet = { id: '1', name: 'Wallet', type: 'cash', currency: 'EUR' };
    const visa = { id: '2', name: 'Visa', type: 'creditCard', currency: 'EUR' };

    async function openWallet() {
      const opened = await open('/accounts/1/edit', wallet);
      const { page } = opened;
      const name = () =>
        page().querySelector<HTMLInputElement>('input[name=name]')?.value;
      return { ...opened, name };
    }

    it('leads back to the overview, which shows the changes', async () => {
      const { http, router, page, submit, settle } = await openWallet();

      submit('Purse');
      const request = http.expectOne({ method: 'PUT', url: `${url}/1` });
      expect(request.request.body).toEqual({ name: 'Purse', type: 'cash' });
      request.flush(null);
      await vi.waitFor(() => expect(router.url).toBe('/'));
      TestBed.tick();
      http
        .expectOne(url)
        .flush({ accounts: [{ ...wallet, name: 'Purse', balance: 0 }] });
      await settle();

      expect(page().querySelector('tbody')?.textContent).toContain('Purse');
    });

    it('never shows or saves the Account opened before', async () => {
      const { http, router, page, submit, settle, name } = await openWallet();
      const input = page().querySelector('input[name=name]');
      (input as HTMLInputElement).value = 'Typed for the Wallet';

      await router.navigateByUrl('/accounts/2/edit');
      TestBed.tick();
      expect(name()).toBeUndefined();
      http.expectOne(`${url}/2`).flush(visa);
      await settle();
      expect(name()).toBe('Visa');

      submit('Mastercard');
      const request = http.expectOne({ method: 'PUT', url: `${url}/2` });
      expect(request.request.body).toEqual({
        name: 'Mastercard',
        type: 'creditCard',
      });
      request.error(new ProgressEvent('error'));
      await settle();
      expect(router.url).toBe('/accounts/2/edit');
      expect(name()).toBe('Mastercard');
    });

    it('leaves a User alone who has opened another Account while the first was being saved', async () => {
      const { http, router, submit, settle, name } = await openWallet();
      submit('Purse');
      await router.navigateByUrl('/accounts/2/edit');
      TestBed.tick();
      http.expectOne(`${url}/2`).flush(visa);

      http.expectOne({ method: 'PUT', url: `${url}/1` }).flush(null);
      await vi.waitFor(() => {
        TestBed.tick();
        http.expectOne(url).flush({ accounts: [] });
      });
      await settle();

      expect(router.url).toBe('/accounts/2/edit');
      expect(name()).toBe('Visa');
    });
  });
});
