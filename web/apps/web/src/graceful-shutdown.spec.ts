// @vitest-environment node
import { EventEmitter } from 'node:events';
import { createServer, get, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { closeGracefullyOnSignals } from './graceful-shutdown';

function fakeProcess() {
  return Object.assign(new EventEmitter(), { exit: vi.fn() });
}

function listen(server: Server): Promise<number> {
  return new Promise((done) =>
    server.listen(0, '127.0.0.1', () =>
      done((server.address() as AddressInfo).port),
    ),
  );
}

function request(port: number): Promise<string> {
  return new Promise((done, fail) =>
    get(`http://127.0.0.1:${port}/`, (response) => {
      let body = '';
      response.on('data', (chunk) => (body += chunk));
      response.on('end', () => done(body));
    }).on('error', fail),
  );
}

describe('closeGracefullyOnSignals', () => {
  let respond: () => void;
  let requestArrived: Promise<void>;
  let server: Server;

  beforeEach(() => {
    let arrived: () => void;
    requestArrived = new Promise((done) => (arrived = done));
    server = createServer((_, res) => {
      respond = () => res.end('rendered');
      arrived();
    });
  });

  afterEach(() => {
    if (server.listening) server.close();
  });

  it.each(['SIGTERM', 'SIGINT'] as const)(
    'finishes an in-flight render on %s, then exits with 0',
    async (signal) => {
      const proc = fakeProcess();
      closeGracefullyOnSignals(server, proc);
      const port = await listen(server);
      const response = request(port);
      await requestArrived;

      proc.emit(signal);
      expect(proc.exit).not.toHaveBeenCalled();
      respond();

      expect(await response).toBe('rendered');
      await vi.waitFor(() => expect(proc.exit).toHaveBeenCalledWith(0));
    },
  );

  it('refuses new connections once the signal has arrived', async () => {
    const proc = fakeProcess();
    closeGracefullyOnSignals(server, proc);
    const port = await listen(server);
    const inFlight = request(port);
    await requestArrived;

    proc.emit('SIGTERM');

    await expect(request(port)).rejects.toThrow(/ECONNREFUSED/);
    respond();
    await inFlight;
  });
});
