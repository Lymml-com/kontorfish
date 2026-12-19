// @vitest-environment node
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { exitOnListenError } from './listen-error';

function listen(server: Server, port = 0): Promise<number> {
  return new Promise((done) =>
    server.listen(port, '127.0.0.1', () =>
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
    exitOnListenError(server, target);

    server.listen(port, '127.0.0.1');

    await vi.waitFor(() => expect(target.exit).toHaveBeenCalledWith(1));
    expect(log).toHaveBeenCalledWith(
      expect.objectContaining({ code: 'EADDRINUSE' }),
    );
  });

  it('leaves errors after the server has started alone', async () => {
    const target = { exit: vi.fn() };
    const server = newServer();
    exitOnListenError(server, target);
    await listen(server);
    server.on('error', () => undefined);

    server.emit('error', new Error('accept EMFILE'));

    expect(target.exit).not.toHaveBeenCalled();
  });
});
