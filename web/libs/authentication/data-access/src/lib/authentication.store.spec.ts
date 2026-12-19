import { provideHttpClient, withFetch } from '@angular/common/http';
import {
  HttpTestingController,
  provideHttpClientTesting,
} from '@angular/common/http/testing';
import { ApplicationRef, TransferState } from '@angular/core';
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
    expect(store.submitting()).toBe(true);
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

    expect(store.submitting()).toBe(false);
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

    expect(store.submitting()).toBe(false);
    expect(store.status()).toBe('noUser');
    expect(store.errors()).toEqual([
      'Passwords must be at least 15 characters.',
    ]);

    store.signUp(credentials);
    expect(store.errors()).toEqual([]);
    http.expectOne('/api/register').error(new ProgressEvent('error'));
    expect(store.errors()).toEqual([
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
    expect(store.errors()).toEqual([
      'Sign-up is closed, because this Kontorfish already has a User.',
    ]);
  });

  it('says so when the User was created but could not be signed in', async () => {
    const { store, http } = await setupSignedOut(false);

    store.signUp(credentials);
    http.expectOne('/api/register').flush(null);
    http.expectOne(signInUrl).error(new ProgressEvent('error'));

    expect(store.submitting()).toBe(false);
    expect(store.status()).toBe('signedOut');
    expect(store.errors()).toEqual([
      "You're signed up, but signing in failed.",
    ]);
  });

  it('signs a User in with a cookie instead of tokens', async () => {
    const { store, http } = await setupSignedOut(true);

    store.signIn(credentials);
    expect(store.submitting()).toBe(true);
    const signIn = http.expectOne(signInUrl);
    expect(signIn.request.body).toEqual(credentials);
    signIn.flush(null);
    TestBed.tick();
    http
      .expectOne('/api/manage/info')
      .flush({ email: credentials.email, isEmailConfirmed: false });
    await stable();

    expect(store.submitting()).toBe(false);
    expect(store.status()).toBe('signedIn');
    expect(store.email()).toBe(credentials.email);
  });

  it('explains rejected credentials, including the lockout, until the next attempt', async () => {
    const { store, http } = await setupSignedOut(true);

    store.signIn(credentials);
    http.expectOne(signInUrl).flush({ detail: 'Failed' }, unauthorized);

    expect(store.submitting()).toBe(false);
    expect(store.status()).toBe('signedOut');
    expect(store.errors()).toEqual([
      'The email address or password is wrong. After five failed attempts, sign-in is locked for five minutes.',
    ]);

    store.signIn(credentials);
    expect(store.errors()).toEqual([]);
    http.expectOne(signInUrl).flush(null);
  });

  it.each([
    ['no answer', { status: 0, statusText: '' }],
    ['a gateway error', { status: 502, statusText: 'Bad Gateway' }],
  ])(
    "doesn't blame the credentials for %s when signing in",
    async (_, failure) => {
      const { store, http } = await setupSignedOut(true);

      store.signIn(credentials);
      const signIn = http.expectOne(signInUrl);
      if (failure.status === 0) signIn.error(new ProgressEvent('error'));
      else signIn.flush(null, failure);

      expect(store.status()).toBe('signedOut');
      expect(store.errors()).toEqual([
        "Kontorfish couldn't be reached. Try again in a moment.",
      ]);
    },
  );

  describe('signed in', () => {
    async function setupSignedIn() {
      const { store, http } = setup();
      http.expectOne('/api/users/exists').flush({ userExists: true });
      http
        .expectOne('/api/manage/info')
        .flush({ email: credentials.email, isEmailConfirmed: false });
      await stable();
      return { store, http };
    }

    it.each([
      ['ends the session', { status: 204, statusText: 'No Content' }],
      ['finds the session already ended', unauthorized],
    ])('is signed out when signing out %s', async (_, answer) => {
      const { store, http } = await setupSignedIn();

      const signedOut = store.signOut();
      expect(store.signingOut()).toBe(true);
      const signOut = http.expectOne('/api/sign-out');
      // The API only accepts JSON here, so that no other site can call it.
      expect(signOut.request.body).toEqual({});
      signOut.flush(null, answer);

      expect(await signedOut).toBe(true);
      expect(store.signingOut()).toBe(false);
      expect(store.status()).toBe('signedOut');
      expect(store.email()).toBeNull();
    });

    it('stays signed in when signing out fails, until another attempt', async () => {
      const { store, http } = await setupSignedIn();

      const failed = store.signOut();
      http.expectOne('/api/sign-out').error(new ProgressEvent('error'));

      expect(await failed).toBe(false);
      expect(store.signOutFailed()).toBe(true);
      expect(store.status()).toBe('signedIn');

      const signedOut = store.signOut();
      expect(store.signOutFailed()).toBe(false);
      http.expectOne('/api/sign-out').flush(null);
      expect(await signedOut).toBe(true);
    });

    it.each([
      ['still exists', 'signedIn', null],
      ['has ended', 'signedOut', unauthorized],
    ])('checks whether the session %s', async (_, status, rejection) => {
      const { store, http } = await setupSignedIn();

      store.checkSession();
      TestBed.tick();
      expect(store.checkingSession()).toBe(true);
      expect(store.status()).toBe('signedIn');
      http
        .expectOne('/api/manage/info')
        .flush(
          rejection ? null : { email: credentials.email },
          rejection ?? undefined,
        );
      await stable();

      expect(store.checkingSession()).toBe(false);
      expect(store.status()).toBe(status);
    });

    it('can sign in again after signing out', async () => {
      const { store, http } = await setupSignedIn();
      const signedOut = store.signOut();
      http.expectOne('/api/sign-out').flush(null);
      await signedOut;
      await stable();

      store.signIn(credentials);
      http.expectOne(signInUrl).flush(null);
      TestBed.tick();
      http
        .expectOne('/api/manage/info')
        .flush({ email: credentials.email, isEmailConfirmed: false });
      await stable();

      expect(store.status()).toBe('signedIn');
    });
  });
});

describe('AuthenticationStore after server-side rendering', () => {
  /** Renders on the server with these answers, then starts the app in the browser with what the page carries. */
  async function renderThenStart(
    answer: (http: HttpTestingController) => void,
  ) {
    const start = () => {
      TestBed.configureTestingModule({
        providers: [
          provideHttpClient(),
          provideHttpClientTesting(),
          AuthenticationStore,
        ],
      });
      return TestBed.inject(HttpTestingController);
    };
    let http = start();
    TestBed.inject(AuthenticationStore);
    TestBed.tick();
    answer(http);
    await TestBed.inject(ApplicationRef).whenStable();
    const page: object = JSON.parse(TestBed.inject(TransferState).toJson());

    TestBed.resetTestingModule();
    http = start();
    const transferState = TestBed.inject(TransferState);
    for (const [key, value] of Object.entries(page)) {
      transferState.set(key as never, value);
    }
    const store = TestBed.inject(AuthenticationStore);
    return { http, store };
  }

  it.each([
    ['noUser', false, null],
    ['signedOut', true, null],
    ['signedIn', true, 'first@example.com'],
  ] as const)(
    'is %s at once, without asking the API again',
    async (status, userExists, email) => {
      const { store, http } = await renderThenStart((http) => {
        http.expectOne('/api/users/exists').flush({ userExists });
        http
          .expectOne('/api/manage/info')
          .flush(
            email && { email, isEmailConfirmed: false },
            email ? undefined : unauthorized,
          );
      });

      expect(store.status()).toBe(status);
      expect(store.email()).toBe(email);
      TestBed.tick();
      http.verify();
    },
  );

  it('asks the API itself when the server could not reach it', async () => {
    const { store, http } = await renderThenStart((http) => {
      http.expectOne('/api/users/exists').flush({ userExists: true });
      http.expectOne('/api/manage/info').error(new ProgressEvent('error'));
    });

    expect(store.status()).toBe('loading');
    TestBed.tick();
    http.expectOne('/api/users/exists');
    http.expectOne('/api/manage/info');
  });
});

describe('AuthenticationStore against an API that stops answering', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.useRealTimers();
  });

  it('gives up signing in after 10 seconds', async () => {
    // The timeout lives in Angular's fetch backend, so this test goes through fetch itself.
    const fetch = vi.fn((url: RequestInfo | URL, init?: RequestInit) => {
      if (String(url).endsWith('/users/exists')) {
        return Promise.resolve(Response.json({ userExists: true }));
      }
      if (String(url).endsWith('/manage/info')) {
        return Promise.resolve(new Response(null, unauthorized));
      }
      return new Promise<Response>((_resolve, reject) =>
        init?.signal?.addEventListener('abort', () =>
          reject(init.signal?.reason),
        ),
      );
    });
    vi.useFakeTimers();
    vi.stubGlobal('fetch', fetch);
    TestBed.configureTestingModule({
      providers: [provideHttpClient(withFetch()), AuthenticationStore],
    });
    const store = TestBed.inject(AuthenticationStore);
    TestBed.tick();
    await vi.advanceTimersByTimeAsync(0);
    expect(store.status()).toBe('signedOut');

    store.signIn(credentials);
    await vi.advanceTimersByTimeAsync(9_999);
    expect(store.submitting()).toBe(true);

    await vi.advanceTimersByTimeAsync(1);
    expect(store.submitting()).toBe(false);
    expect(store.errors()).toEqual([
      "Kontorfish couldn't be reached. Try again in a moment.",
    ]);
  });
});
