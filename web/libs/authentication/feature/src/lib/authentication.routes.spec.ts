import { provideHttpClient } from '@angular/common/http';
import {
  HttpTestingController,
  provideHttpClientTesting,
} from '@angular/common/http/testing';
import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter, Router, RouterOutlet } from '@angular/router';
import { AuthenticationStore } from '@kontorfish/authentication/data-access';
import { authenticationRoutes } from './authentication.routes';
import { UserSession } from './user-session/user-session';

const unauthorized = { status: 401, statusText: 'Unauthorized' };
const user = { email: 'first@example.com', isEmailConfirmed: false };

@Component({
  imports: [RouterOutlet, UserSession],
  template: `<kf-user-session /><router-outlet />`,
})
class TestApp {}

describe('signing up, in and out', () => {
  async function open(
    path: string,
    {
      userExists,
      signedIn = false,
    }: { userExists: boolean; signedIn?: boolean },
  ) {
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideRouter([...authenticationRoutes, { path: '', children: [] }]),
        AuthenticationStore,
      ],
    });
    const fixture = TestBed.createComponent(TestApp);
    const http = TestBed.inject(HttpTestingController);
    const router = TestBed.inject(Router);
    const page: HTMLElement = fixture.nativeElement;
    await router.navigateByUrl(path);
    TestBed.tick();
    const answerSession = (isSignedIn: boolean) =>
      http
        .expectOne('/api/manage/info')
        .flush(isSignedIn ? user : null, isSignedIn ? undefined : unauthorized);
    http.expectOne('/api/users/exists').flush({ userExists });
    answerSession(signedIn);
    await fixture.whenStable();

    const submit = (button: string) => {
      const type = (name: string, value: string) =>
        ((page.querySelector(`input[name=${name}]`) as HTMLInputElement).value =
          value);
      type('email', 'first@example.com');
      type('password', 'correct horse battery staple');
      click(button);
    };
    const click = (name: string) =>
      [...page.querySelectorAll('button')]
        .find((button) => button.textContent?.trim() === name)
        ?.click();
    const settle = () => fixture.whenStable();
    return { http, page, router, submit, click, settle, answerSession };
  }

  const heading = (page: HTMLElement) => page.querySelector('h2')?.textContent;

  afterEach(() => TestBed.inject(HttpTestingController).verify());

  it.each(['/sign-up', '/sign-in'])(
    '%s shows the sign-up form while no User exists, and signs the first one in',
    async (path) => {
      const { http, page, submit, settle, answerSession } = await open(path, {
        userExists: false,
      });
      expect(heading(page)).toBe('Sign up');

      submit('Sign up');
      http.expectOne('/api/register').flush(null);
      http.expectOne('/api/login?useCookies=true').flush(null);
      TestBed.tick();
      answerSession(true);
      await settle();

      expect(page.textContent).toContain('Signed in as first@example.com');
      expect(page.querySelector('form')).toBeNull();
    },
  );

  it.each(['/sign-up', '/sign-in'])(
    '%s shows the sign-in form once a User exists, and signs them in',
    async (path) => {
      const { http, page, submit, settle, answerSession } = await open(path, {
        userExists: true,
      });
      expect(heading(page)).toBe('Sign in');

      submit('Sign in');
      http.expectOne('/api/login?useCookies=true').flush(null);
      TestBed.tick();
      answerSession(true);
      await settle();

      expect(page.textContent).toContain('Signed in as first@example.com');
      expect(page.querySelector('form')).toBeNull();
    },
  );

  it('signing out leads to the sign-in form', async () => {
    const { http, page, router, click, settle } = await open('/', {
      userExists: true,
      signedIn: true,
    });

    click('Sign out');
    http.expectOne('/api/sign-out').flush(null);
    await settle();

    expect(router.url).toBe('/sign-in');
    expect(heading(page)).toBe('Sign in');
    expect(page.textContent).not.toContain('Signed in as');
  });

  it('stays on the page when signing out fails', async () => {
    const { http, page, router, click, settle } = await open('/', {
      userExists: true,
      signedIn: true,
    });

    click('Sign out');
    http.expectOne('/api/sign-out').error(new ProgressEvent('error'));
    await settle();

    expect(router.url).toBe('/');
    expect(page.querySelector('[role=alert]')?.textContent).toContain(
      "you're still signed in",
    );
  });
});
