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
  async function open(path: string) {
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
});
