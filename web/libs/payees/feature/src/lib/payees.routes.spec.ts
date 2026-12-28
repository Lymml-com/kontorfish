import { provideHttpClient } from '@angular/common/http';
import {
  HttpTestingController,
  provideHttpClientTesting,
} from '@angular/common/http/testing';
import { ApplicationInitStatus } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { provideTranslations, sharedTranslations } from '@kontorfish/shared/ui';
import { payeesRoutes } from './payees.routes';

const origin = document.location.origin;

describe('payeesRoutes', () => {
  /** Opens the payee's page and submits its form with this name. */
  async function rename(name: string) {
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideRouter([{ path: 'payees', children: payeesRoutes }]),
        provideTranslations(() => 'en', sharedTranslations),
      ],
    });
    await TestBed.inject(ApplicationInitStatus).donePromise;
    const harness = await RouterTestingHarness.create('/payees/p/edit');
    const http = TestBed.inject(HttpTestingController);
    const page = () => harness.fixture.nativeElement as HTMLElement;
    const settle = async () => {
      await harness.fixture.whenStable();
      harness.detectChanges();
    };
    const answer = async (id: string) => {
      TestBed.tick();
      http
        .expectOne(`${origin}/api/payees/${id}`)
        .flush({ id, name: 'Rwe', version: 7 });
      await settle();
    };
    const input = () =>
      page().querySelector<HTMLInputElement>('input[name=name]');

    await answer('p');
    const field = input();
    if (field) field.value = name;
    page()
      .querySelector('form')
      ?.dispatchEvent(new Event('submit', { cancelable: true }));
    const save = http.expectOne({ method: 'PUT', url: '/api/payees/p' });
    expect(save.request.body).toEqual({ name, version: 7 });
    return {
      http,
      page,
      input,
      settle,
      answer,
      save,
      router: TestBed.inject(Router),
    };
  }

  afterEach(() => TestBed.inject(HttpTestingController).verify());

  it('leads from the form to the list, which shows the new name', async () => {
    const { http, page, settle, router, save } = await rename('Rewe');

    save.flush(null, { status: 204, statusText: 'No Content' });
    await vi.waitFor(() => expect(router.url).toBe('/payees'));
    TestBed.tick();
    http.expectOne(`${origin}/api/payees/with-mentions`).flush({
      payees: [
        {
          id: 'p',
          name: 'Rewe',
          transactionCount: 1,
          recurringTransactionCount: 0,
        },
      ],
    });
    await settle();

    expect(page().querySelector('tbody')?.textContent).toContain('Rewe');
  });

  it.each([
    [404, "doesn't exist any more"],
    [409, 'has been changed in the meantime'],
  ])('keeps what was entered after a %i', async (status, message) => {
    const { page, input, settle, router, save } = await rename('Rewe');

    save.flush(null, { status, statusText: 'Error' });
    await settle();

    expect(router.url).toBe('/payees/p/edit');
    expect(page().querySelector('[role=alert]')?.textContent).toContain(
      message,
    );
    expect(input()?.value).toBe('Rewe');
  });

  it('leaves a User alone who has opened another payee while it was being saved', async () => {
    const { answer, settle, router, save } = await rename('Rewe');
    await router.navigateByUrl('/payees/q/edit');
    await answer('q');

    save.flush(null, { status: 204, statusText: 'No Content' });
    await settle();

    expect(router.url).toBe('/payees/q/edit');
  });
});
