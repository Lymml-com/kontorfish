import type { Server } from 'node:http';

/**
 * Exits with 1 when the server can't listen. Without this, Angular SSR's `uncaughtException`
 * handler only logs the error and the process ends with 0.
 */
export function exitOnListenError(
  server: Server,
  target: { exit(code: number): void } = process,
): void {
  const fail = (error: Error) => {
    console.error(error);
    target.exit(1);
  };
  server.once('error', fail);
  server.once('listening', () => server.off('error', fail));
}
