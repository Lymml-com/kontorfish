import { provideHttpClient } from '@angular/common/http';
import {
  HttpTestingController,
  provideHttpClientTesting,
} from '@angular/common/http/testing';
import { ApplicationRef } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { AuthenticationStore } from './authentication.store';

const credentials = {
  email: 'first@example.com',
  password: 'correct horse battery staple',
};
const unauthorized = { status: 401, statusText: 'Unauthorized' };
const signInUrl = '/api/login?useCookies=true';

describe('AuthenticationStore', () => {
  const stable = () => TestBed.inject(ApplicationRef).whenStable();

  function setup() {
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        AuthenticationStore,
      ],
    });
    const store = TestBed.inject(AuthenticationStore);
    TestBed.tick();
    return { store, http: TestBed.inject(HttpTestingController) };
  }

  async function setupSignedOut(userExists: boolean) {
    const { store, http } = setup();
    http.expectOne('/api/users/exists').flush({ userExists });
    http.expectOne('/api/manage/info').flush(null, unauthorized);
    await stable();
    return { store, http };
  }

  afterEach(() => TestBed.inject(HttpTestingController).verify());

  it('is loading until the API has answered', async () => {
    const { store, http } = setup();
    expect(store.status()).toBe('loading');

    http.expectOne('/api/users/exists').flush({ userExists: true });
    await Promise.resolve();
    expect(store.status()).toBe('loading');

    http.expectOne('/api/manage/info').flush(null, unauthorized);
    await stable();
    expect(store.status()).toBe('signedOut');
  });

  it('reports a new instance, which has no User yet', async () => {
    const { store } = await setupSignedOut(false);

    expect(store.status()).toBe('noUser');
    expect(store.email()).toBeNull();
  });

  it('reports who is signed in', async () => {
    const { store, http } = setup();
    http.expectOne('/api/users/exists').flush({ userExists: true });
    http
      .expectOne('/api/manage/info')
      .flush({ email: 'first@example.com', isEmailConfirmed: false });
    await stable();

    expect(store.status()).toBe('signedIn');
    expect(store.email()).toBe('first@example.com');
  });

  it.each(['/api/users/exists', '/api/manage/info'])(
    'reports the API unreachable when %s fails, and recovers on a retry',
    async (failing) => {
      const { store, http } = setup();
      const answer = (url: string) =>
        url === '/api/users/exists'
          ? http.expectOne(url).flush({ userExists: true })
          : http.expectOne(url).flush(null, unauthorized);
      const other = ['/api/users/exists', '/api/manage/info'].filter(
        (url) => url !== failing,
      )[0];
      http.expectOne(failing).error(new ProgressEvent('error'));
      answer(other);
      await stable();
      expect(store.status()).toBe('unreachable');

      store.load();
      TestBed.tick();
      answer(failing);
      answer(other);
      await stable();
      expect(store.status()).toBe('signedOut');
    },
  );

  it('signs the first User up and then in, with a cookie instead of tokens', async () => {
    const { store, http } = await setupSignedOut(false);

    store.signUp(credentials);
    expect(store.signingUp()).toBe(true);
    const register = http.expectOne('/api/register');
    expect(register.request.body).toEqual(credentials);
    register.flush(null);
    const signIn = http.expectOne(signInUrl);
    expect(signIn.request.body).toEqual(credentials);
    signIn.flush(null);
    TestBed.tick();
    http
      .expectOne('/api/manage/info')
      .flush({ email: credentials.email, isEmailConfirmed: false });
    await stable();

    expect(store.signingUp()).toBe(false);
    expect(store.status()).toBe('signedIn');
    expect(store.email()).toBe(credentials.email);
  });

  it("shows the API's reasons for rejecting a sign-up until the next attempt", async () => {
    const { store, http } = await setupSignedOut(false);

    store.signUp({ ...credentials, password: 'short' });
    http.expectOne('/api/register').flush(
      {
        errors: {
          PasswordTooShort: ['Passwords must be at least 15 characters.'],
        },
      },
      { status: 400, statusText: 'Bad Request' },
    );

    expect(store.signingUp()).toBe(false);
    expect(store.status()).toBe('noUser');
    expect(store.signUpErrors()).toEqual([
      'Passwords must be at least 15 characters.',
    ]);

    store.signUp(credentials);
    expect(store.signUpErrors()).toEqual([]);
    http.expectOne('/api/register').error(new ProgressEvent('error'));
    expect(store.signUpErrors()).toEqual([
      "Kontorfish couldn't be reached. Try again in a moment.",
    ]);
  });

  it('closes sign-up when someone else signed up first', async () => {
    const { store, http } = await setupSignedOut(false);

    store.signUp(credentials);
    http
      .expectOne('/api/register')
      .flush(
        { title: 'Sign-up is closed' },
        { status: 403, statusText: 'Forbidden' },
      );

    expect(store.status()).toBe('signedOut');
    expect(store.signUpErrors()).toEqual([]);
  });

  it('says so when the User was created but could not be signed in', async () => {
    const { store, http } = await setupSignedOut(false);

    store.signUp(credentials);
    http.expectOne('/api/register').flush(null);
    http.expectOne(signInUrl).error(new ProgressEvent('error'));

    expect(store.signingUp()).toBe(false);
    expect(store.status()).toBe('signedOut');
    expect(store.signUpErrors()).toEqual([
      "You're signed up, but signing in failed.",
    ]);
  });
});
