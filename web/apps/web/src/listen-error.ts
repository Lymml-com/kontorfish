import type { Server } from 'node:http';

/**
 * Starts the server through `listen` and exits with 1 when it can't listen. Without this, Angular
 * SSR's `uncaughtException` handler only logs the error and the process ends with 0.
 */
export function exitOnListenError(
  listen: () => Server,
  target: { exit(code: number): void } = process,
): Server | undefined {
  const fail = (error: unknown) => {
    console.error(error);
    target.exit(1);
  };
  try {
    const server = listen();
    server.once('error', fail);
    server.once('listening', () => server.off('error', fail));
    return server;
  } catch (error) {
    // An invalid port throws instead of emitting an error.
    fail(error);
    return undefined;
  }
}
