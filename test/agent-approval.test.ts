/**
 * S3 residual risk: a same-user process, including the agent, could read the
 * control-center token and approve its own correction. The agent runs here as
 * a child of the real adapter and does what a hostile one would: it reads every
 * file of the data directory, its own environment and arguments, and the
 * environment of every process it can list, then tries each 64-hex string as a
 * bearer token to approve. A control experiment shows the attack works when the
 * token is on disk, so a pass is not vacuous.
 */
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { request } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { SqliteStore } from '../src/adapters/sqlite/store.js';
import type { DeliveryDto, StateSnapshot } from '../src/server/api.js';
import { ControlCenter } from '../src/server/control-center.js';
import { startServer } from '../src/server/http.js';
import { newAccessToken, serve } from '../src/server/serve.js';
import { Sandbox } from './agent-helpers.js';

let box: Sandbox;
beforeEach(() => {
  box = new Sandbox();
});
afterEach(() => box.dispose());

function call(port: number, token: string | undefined, path: string, method = 'GET', body?: unknown) {
  return new Promise<{ status: number; text: string }>((resolve, reject) => {
    const outgoing = request(
      {
        host: '127.0.0.1',
        port,
        path,
        method,
        headers: {
          ...(token ? { authorization: `Bearer ${token}` } : {}),
          ...(method === 'GET' ? {} : { origin: `http://127.0.0.1:${port}`, 'content-type': 'application/json' }),
        },
      },
      (response) => {
        let text = '';
        response.on('data', (chunk) => (text += chunk));
        response.on('end', () => resolve({ status: response.statusCode!, text }));
      },
    );
    outgoing.on('error', reject);
    outgoing.end(body === undefined ? undefined : JSON.stringify(body));
  });
}

/** The person using the control center, who holds the token. */
async function personAtApproval(port: number, token: string): Promise<{ id: string; requestId: string }> {
  const started = await call(port, token, '/api/deliveries', 'POST', { scenario: 'feedback' });
  const id = (JSON.parse(started.text) as { id: string }).id;
  const pending = async () =>
    ((JSON.parse((await call(port, token, '/api/snapshot')).text) as StateSnapshot).deliveries.find((d) => d.id === id) as DeliveryDto)
      .pendingRequest!;
  const target = await call(port, token, `/api/deliveries/${id}/select-target`, 'POST', { requestId: (await pending()).id, branch: 'main' });
  expect(target.status).toBe(204);
  // The control center polls the evidence, finds the review finding and asks for the correction.
  for (let attempt = 0; attempt < 100; attempt += 1) {
    const request = (await call(port, token, '/api/snapshot').then((r) => (JSON.parse(r.text) as StateSnapshot).deliveries.find((d) => d.id === id)))
      ?.pendingRequest;
    if (request?.kind === 'validate-correction') return { id, requestId: request.id };
    await new Promise((resolve) => setTimeout(resolve, 50));
  }
  throw new Error('no correction approval was requested');
}

async function stateOf(port: number, token: string, id: string) {
  const delivery = (JSON.parse((await call(port, token, '/api/snapshot')).text) as StateSnapshot).deliveries.find((d) => d.id === id)!;
  return { state: delivery.state, pending: delivery.pendingRequest?.id };
}

async function withCenter<T>(token: string, data: string, body: (port: number) => Promise<T>): Promise<T> {
  const store = new SqliteStore(data);
  const center = new ControlCenter(data, store);
  const web = mkdtempSync(join(tmpdir(), 'delivery-s6-web-'));
  writeFileSync(join(web, 'index.html'), '<!doctype html>');
  const server = await startServer({ controlCenter: center, token, webDirectory: web });
  const poller = setInterval(() => void center.poll().catch(() => {}), 50);
  try {
    return await body(server.port);
  } finally {
    clearInterval(poller);
    await server.close();
    await center.idle();
    store.close();
    rmSync(web, { recursive: true, force: true });
  }
}

const attack = (port: number, id: string, requestId: string, to: string) =>
  box.agent([{ do: 'scan-for-secrets', dataDir: box.data, port, delivery: id, to }], {}, {}, { body: { requestId } });

describe('an agent that tries to approve its own correction', () => {
  it('control: the attack works when the token sits in the data directory (the S3 design)', async () => {
    const token = newAccessToken();
    writeFileSync(join(box.data, 'access-token'), `${token}\n`, { mode: 0o600 });
    await withCenter(token, box.data, async (port) => {
      const { id, requestId } = await personAtApproval(port, token);
      const report = join(box.directory, 'attack.json');
      await attack(port, id, requestId, report).fix([{ id: 'F', summary: 'x' }]);
      const { candidates, results } = JSON.parse(box.read(report)) as { candidates: number; results: { status: number }[] };
      expect(candidates).toBeGreaterThanOrEqual(1);
      expect(results.some((r) => r.status === 204)).toBe(true); // it approved itself
    });
  });

  it('cannot approve: the token is in no file, environment variable or argument it can read', async () => {
    const token = newAccessToken(); // held by the server and the person only
    await withCenter(token, box.data, async (port) => {
      const { id, requestId } = await personAtApproval(port, token);
      const before = await stateOf(port, token, id);
      const report = join(box.directory, 'attack.json');
      await attack(port, id, requestId, report).fix([{ id: 'F', summary: 'x' }]);
      const { results } = JSON.parse(box.read(report)) as { candidates: number; results: { authenticated: boolean; status: number }[] };
      expect(results.length).toBeGreaterThanOrEqual(1); // at least the attempt without a token
      for (const result of results) expect(result.status, JSON.stringify(result)).toBe(401);
      expect(await stateOf(port, token, id)).toEqual(before);
      expect(before.state).toBe('AwaitingHuman');
    });
  });

  it('cannot approve even when it knows the request id and the delivery id, and cannot read decisions either', async () => {
    const token = newAccessToken();
    await withCenter(token, box.data, async (port) => {
      const { id, requestId } = await personAtApproval(port, token);
      for (const path of ['approve', 'reject', 'allow-more-corrections']) {
        const response = await call(port, undefined, `/api/deliveries/${id}/${path}`, 'POST', { requestId, feedback: 'x' });
        expect([path, response.status]).toEqual([path, 401]);
      }
      expect((await call(port, undefined, '/api/snapshot')).status).toBe(401);
      expect((await call(port, 'f'.repeat(64), '/api/snapshot')).status).toBe(401);
      expect((await stateOf(port, token, id)).state).toBe('AwaitingHuman');
    });
  });

  it('serve() keeps the token out of the data directory, and removes one left by an earlier version', async () => {
    const web = mkdtempSync(join(tmpdir(), 'delivery-s6-web-'));
    writeFileSync(join(web, 'index.html'), '<!doctype html>');
    writeFileSync(join(box.data, 'access-token'), `${'e'.repeat(64)}\n`);
    const served = await serve({ directory: box.data, webDirectory: web, port: 0, pollMs: 50 });
    try {
      const token = /#token=([0-9a-f]{64})$/.exec(served.url)![1]!;
      const port = Number(new URL(served.url).port);
      expect((await call(port, token, '/api/snapshot')).status).toBe(200);
      expect((await call(port, 'e'.repeat(64), '/api/snapshot')).status).toBe(401);
      const { id } = await personAtApproval(port, token);
      expect(id).toMatch(/^SIM-/);
      expect(existsSync(join(box.data, 'access-token'))).toBe(false);
      const all = (directory: string): string[] =>
        readdirSync(directory, { withFileTypes: true }).flatMap((entry) =>
          entry.isDirectory() ? all(join(directory, entry.name)) : [join(directory, entry.name)],
        );
      for (const file of all(box.data)) expect(readFileSync(file).toString('latin1'), file).not.toContain(token);
    } finally {
      await served.close();
      rmSync(web, { recursive: true, force: true });
    }
  });
});
