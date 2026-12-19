import { provideHttpClient } from '@angular/common/http';
import {
  HttpTestingController,
  provideHttpClientTesting,
} from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { authenticationRoutes } from './authentication.routes';

const unauthorized = { status: 401, statusText: 'Unauthorized' };

describe('the sign-up page', () => {
  async function open(userExists: boolean) {
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideRouter(authenticationRoutes),
      ],
    });
    const harness = await RouterTestingHarness.create('/sign-up');
    const http = TestBed.inject(HttpTestingController);
    const page = harness.routeNativeElement as HTMLElement;
    const settle = async () => {
      await harness.fixture.whenStable();
      harness.detectChanges();
    };
    http.expectOne('/api/users/exists').flush({ userExists });
    http.expectOne('/api/manage/info').flush(null, unauthorized);
    await settle();
    return { http, page, settle };
  }

  afterEach(() => TestBed.inject(HttpTestingController).verify());

  it('signs the first User up and shows who is signed in', async () => {
    const { http, page, settle } = await open(false);
    const type = (name: string, value: string) =>
      ((page.querySelector(`input[name=${name}]`) as HTMLInputElement).value =
        value);
    type('email', 'first@example.com');
    type('password', 'correct horse battery staple');
    page.querySelector('button')?.click();

    http.expectOne('/api/register').flush(null);
    http.expectOne('/api/login?useCookies=true').flush(null);
    TestBed.tick();
    http
      .expectOne('/api/manage/info')
      .flush({ email: 'first@example.com', isEmailConfirmed: false });
    await settle();

    expect(page.textContent).toContain('Signed in as first@example.com');
    expect(page.querySelector('form')).toBeNull();
  });

  it('offers no form once a User exists', async () => {
    const { page } = await open(true);

    expect(page.textContent).toContain('Sign-up is closed');
    expect(page.querySelector('form')).toBeNull();
  });
});
