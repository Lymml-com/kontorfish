import { provideHttpClient } from '@angular/common/http';
import {
  HttpTestingController,
  provideHttpClientTesting,
} from '@angular/common/http/testing';
import { ApplicationInitStatus, Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter, Router, RouterOutlet } from '@angular/router';
import { AuthenticationStore } from '@kontorfish/authentication/data-access';
import { authenticationTranslations } from '@kontorfish/authentication/ui';
import { LOAD_PAGE } from '@kontorfish/shared/data-access';
import { provideTranslations, sharedTranslations } from '@kontorfish/shared/ui';
import { authenticationRoutes } from './authentication.routes';
import { requireSignIn } from './require-sign-in';
import { UserSession } from './user-session/user-session';

const unauthorized = { status: 401, statusText: 'Unauthorized' };
const user = { email: 'first@example.com', isEmailConfirmed: false };

@Component({
  imports: [RouterOutlet, UserSession],
  template: `<kf-user-session /><router-outlet />`,
})
class TestApp {}

@Component({ template: 'Finances' })
class ProtectedPage {}

describe('signing up, in and out', () => {
  async function open(
    path: string,
    {
      userExists,
      signedIn = false,
      reachable = true,
    }: { userExists: boolean; signedIn?: boolean; reachable?: boolean },
  ) {
    const loadPage = vi.fn();
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideRouter([
          ...authenticationRoutes,
          {
            path: '',
            ...requireSignIn,
            children: [
              { path: '', pathMatch: 'full', component: ProtectedPage },
              { path: 'accounts/:id', component: ProtectedPage },
            ],
          },
        ]),
        AuthenticationStore,
        { provide: LOAD_PAGE, useValue: loadPage },
        provideTranslations(
          () => 'en',
          sharedTranslations,
          authenticationTranslations,
        ),
      ],
    });
    await TestBed.inject(ApplicationInitStatus).donePromise;
    const fixture = TestBed.createComponent(TestApp);
    const http = TestBed.inject(HttpTestingController);
    const router = TestBed.inject(Router);
    const page: HTMLElement = fixture.nativeElement;
    const navigated = router.navigateByUrl(path);
    TestBed.tick();
    const answerSession = (isSignedIn: boolean) =>
      http
        .expectOne('/api/manage/info')
        .flush(isSignedIn ? user : null, isSignedIn ? undefined : unauthorized);
    expect(page.textContent).not.toContain('Finances');
    if (reachable) {
      http.expectOne('/api/users/exists').flush({ userExists });
      answerSession(signedIn);
    } else {
      http.expectOne('/api/users/exists').error(new ProgressEvent('error'));
      http.expectOne('/api/manage/info').error(new ProgressEvent('error'));
    }
    await navigated;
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
    return {
      http,
      page,
      router,
      loadPage,
      submit,
      click,
      settle,
      answerSession,
    };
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

  it('signing out loads the sign-in page anew, so nothing of the User stays in memory', async () => {
    const { http, page, loadPage, click, settle } = await open('/', {
      userExists: true,
      signedIn: true,
    });

    click('Sign out');
    http.expectOne('/api/sign-out').flush(null);
    await settle();

    expect(loadPage).toHaveBeenCalledExactlyOnceWith('/sign-in');
    expect(page.textContent).not.toContain('Signed in as');
  });

  it('stays on the page when signing out fails', async () => {
    const { http, page, router, loadPage, click, settle } = await open('/', {
      userExists: true,
      signedIn: true,
    });

    click('Sign out');
    http.expectOne('/api/sign-out').error(new ProgressEvent('error'));
    await settle();

    expect(router.url).toBe('/');
    expect(loadPage).not.toHaveBeenCalled();
    expect(page.querySelector('[role=alert]')?.textContent).toContain(
      "you're still signed in",
    );
  });

  it.each([
    ['sign-up while no User exists', false, '/sign-up'],
    ['sign-in once a User exists', true, '/sign-in'],
  ])(
    'a signed-out visitor is led to %s, and then back by loading the page they opened',
    async (_, userExists, form) => {
      const { http, page, router, loadPage, submit, settle, answerSession } =
        await open('/accounts/1?tab=all&q=a%26b#latest', { userExists });
      expect(
        router.parseUrl(router.url).root.children['primary'].toString(),
      ).toBe(form.slice(1));
      expect(page.textContent).not.toContain('Finances');

      submit(userExists ? 'Sign in' : 'Sign up');
      if (!userExists) http.expectOne('/api/register').flush(null);
      http.expectOne('/api/login?useCookies=true').flush(null);
      TestBed.tick();
      answerSession(true);
      await settle();

      expect(loadPage).toHaveBeenCalledExactlyOnceWith(
        '/accounts/1?tab=all&q=a%26b#latest',
        { replace: true },
      );
    },
  );

  it('a User opens a page without a detour', async () => {
    const { page, router } = await open('/accounts/1', {
      userExists: true,
      signedIn: true,
    });

    expect(router.url).toBe('/accounts/1');
    expect(page.textContent).toContain('Finances');
  });

  describe('a User who moves on to another page', () => {
    /** Resolves once the app asks the API whether the session still exists. */
    async function navigate(router: Router, url: string) {
      const navigated = router.navigateByUrl(url);
      const store = TestBed.inject(AuthenticationStore);
      await vi.waitFor(() => expect(store.checkingSession()).toBe(true));
      TestBed.tick();
      return { navigated };
    }

    async function moveOn() {
      const app = await open('/', { userExists: true, signedIn: true });
      return { ...app, ...(await navigate(app.router, '/accounts/1?tab=all')) };
    }

    it('gets it if the session still exists', async () => {
      const { page, router, navigated, answerSession } = await moveOn();
      expect(router.url).toBe('/');
      expect(page.textContent).toContain('Signed in as first@example.com');

      answerSession(true);
      await navigated;

      expect(router.url).toBe('/accounts/1?tab=all');
    });

    it('also between pages that share a route', async () => {
      const { router, navigated, answerSession } = await moveOn();
      answerSession(true);
      await navigated;

      const onward = await navigate(router, '/accounts/2');
      answerSession(true);
      await onward.navigated;

      expect(router.url).toBe('/accounts/2');
    });

    it('loads it anew if the session has ended elsewhere, so the server leads them to the sign-in form', async () => {
      const { router, loadPage, navigated, answerSession } = await moveOn();

      answerSession(false);
      await navigated;

      expect(loadPage).toHaveBeenCalledExactlyOnceWith('/accounts/1?tab=all');
      expect(router.url).toBe('/');
    });

    it('is told when the API cannot be reached', async () => {
      const { http, page, router, loadPage, navigated, settle } =
        await moveOn();

      http.expectOne('/api/manage/info').error(new ProgressEvent('error'));
      await navigated;
      await settle();

      expect(router.url).toBe('/sign-in?returnTo=%2Faccounts%2F1%3Ftab%3Dall');
      expect(page.textContent).toContain("couldn't be reached");
      expect(loadPage).not.toHaveBeenCalled();
    });
  });

  it('a User who opens the sign-in page is led on to the page it would return to', async () => {
    const { router } = await open('/sign-in?returnTo=%2Faccounts%2F1', {
      userExists: true,
      signedIn: true,
    });

    expect(router.url).toBe('/accounts/1');
  });

  it('a page opens after all once the API can be reached again', async () => {
    const { http, page, loadPage, click, settle, answerSession } = await open(
      '/accounts/1',
      { userExists: true, reachable: false },
    );
    expect(page.textContent).toContain("couldn't be reached");
    expect(page.textContent).not.toContain('Finances');

    click('Try again');
    TestBed.tick();
    http.expectOne('/api/users/exists').flush({ userExists: true });
    answerSession(true);
    await settle();

    expect(loadPage).toHaveBeenCalledExactlyOnceWith('/accounts/1', {
      replace: true,
    });
  });

  it.each([
    'https://evil.example/',
    '//evil.example/',
    '/\\evil.example/',
    '/\t/evil.example/',
    '/.//evil.example/',
    '/%2F/evil.example/../..//evil.example',
    'javascript:alert(1)',
    'accounts/1',
    '/%',
  ])('ignores %j as the page to return to', async (returnTo) => {
    const url = `/sign-in?returnTo=${encodeURIComponent(returnTo)}`;
    const { router } = await open(url, { userExists: true, signedIn: true });

    expect(router.url).toBe('/');
  });

  it.each(['https://evil.example/', '//evil.example/', '/(//evil.example)'])(
    "doesn't load %j after signing in",
    async (returnTo) => {
      const { http, loadPage, submit, settle, answerSession } = await open(
        `/sign-in?returnTo=${encodeURIComponent(returnTo)}`,
        { userExists: true },
      );

      submit('Sign in');
      http.expectOne('/api/login?useCookies=true').flush(null);
      TestBed.tick();
      answerSession(true);
      await settle();

      expect(loadPage).toHaveBeenCalledExactlyOnceWith('/', { replace: true });
    },
  );
});
