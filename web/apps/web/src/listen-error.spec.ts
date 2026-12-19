// @vitest-environment node
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { exitOnListenError } from './listen-error';

function listen(server: Server): Promise<number> {
  return new Promise((done) =>
    server.listen(0, '127.0.0.1', () =>
      done((server.address() as AddressInfo).port),
    ),
  );
}

describe('exitOnListenError', () => {
  const servers: Server[] = [];

  function newServer(): Server {
    const server = createServer();
    servers.push(server);
    return server;
  }

  afterEach(() => {
    vi.restoreAllMocks();
    for (const server of servers.splice(0)) server.close();
  });

  it('logs the error and exits with 1 when the port is taken', async () => {
    const log = vi.spyOn(console, 'error').mockReturnValue();
    const target = { exit: vi.fn() };
    const port = await listen(newServer());
    const server = newServer();

    exitOnListenError(() => server.listen(port, '127.0.0.1'), target);

    await vi.waitFor(() => expect(target.exit).toHaveBeenCalledWith(1));
    expect(log).toHaveBeenCalledWith(
      expect.objectContaining({ code: 'EADDRINUSE' }),
    );
  });

  it('logs the error and exits with 1 when the port is invalid', () => {
    const log = vi.spyOn(console, 'error').mockReturnValue();
    const target = { exit: vi.fn() };

    exitOnListenError(() => newServer().listen(99999), target);

    expect(target.exit).toHaveBeenCalledWith(1);
    expect(log).toHaveBeenCalledWith(
      expect.objectContaining({ code: 'ERR_SOCKET_BAD_PORT' }),
    );
  });

  it('leaves errors after the server has started alone', async () => {
    const target = { exit: vi.fn() };
    const server = newServer();
    const started = new Promise((done) => server.once('listening', done));
    exitOnListenError(() => server.listen(0, '127.0.0.1'), target);
    await started;
    server.on('error', () => undefined);

    server.emit('error', new Error('accept EMFILE'));

    expect(target.exit).not.toHaveBeenCalled();
  });
});
