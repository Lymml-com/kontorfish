import type { Server } from 'node:http';

interface SignalTarget {
  once(signal: NodeJS.Signals, listener: () => void): unknown;
  exit(code: number): void;
}

/**
 * On SIGTERM or SIGINT, stops accepting connections, lets in-flight renders finish, then exits,
 * so `docker stop` doesn't cut pages off halfway.
 */
export function closeGracefullyOnSignals(
  server: Server,
  target: SignalTarget = process,
): void {
  let closing = false;
  // Keep-alive connections would hold close() open after their last response.
  server.on('request', (_, response) =>
    response.once('finish', () => {
      if (closing) setImmediate(() => server.closeIdleConnections());
    }),
  );

  const close = () => {
    closing = true;
    server.close((error) => target.exit(error ? 1 : 0));
  };
  target.once('SIGTERM', close);
  target.once('SIGINT', close);
}
