import { fileURLToPath } from 'node:url';

/** The User that tests/first-sign-up.setup.ts creates. */
export const firstUser = {
  email: 'first@example.com',
  password: 'correct horse battery staple',
};

/** Their session, saved for the tests that run afterwards. */
export const firstUserSession = fileURLToPath(new URL('.auth/first-user.json', import.meta.url));
