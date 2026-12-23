/**
 * The S6 approval guarantee, kept by the real composition: while the agent runs
 * (as a child of the composed adapter, on the same data directory the control
 * center serves), nothing it can read yields the approval credential.
 */
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { request } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { SqliteStore } from '../src/adapters/sqlite/store.js';
import { openRealDelivery } from '../src/composition/real.js';
import { ControlCenter, REAL_ID } from '../src/server/control-center.js';
import { startServer } from '../src/server/http.js';
import type { StateSnapshot } from '../src/server/api.js';
import { newAccessToken, serve } from '../src/server/serve.js';
import { CONTAINED, Lab } from './real-helpers.js';

let lab: Lab;
beforeEach(async () => {
  lab = await Lab.create();
});
afterEach(() => lab.dispose());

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

const snapshot = async (port: number, token: string) => JSON.parse((await call(port, token, '/api/snapshot')).text) as StateSnapshot;

/** The control center over the real composition, in this process, as `delivery-real serve` runs it. */
async function withRealCenter<T>(token: string, body: (center: { port: number; store: SqliteStore; compose: (scenario: string, denyPort?: boolean) => ReturnType<Lab['compose']> }) => Promise<T>) {
  const store = new SqliteStore(lab.data);
  const web = mkdtempSync(join(tmpdir(), 'delivery-s65-web-'));
  writeFileSync(join(web, 'index.html'), '<!doctype html>');
  let server: Awaited<ReturnType<typeof startServer>> | undefined;
  // The real CLI fixes the port up front; here it is known once the server listens. `denyPort: false`
  // leaves the port reachable, to test the token layer on its own.
  const compose = (scenario: string, denyPort = true) =>
    lab.compose(scenario, lab.config(), { deniedLocalPorts: denyPort ? [port] : [] });
  let port = 0;
  const placeholder = await lab.compose(lab.agentScenario());
  const center = new ControlCenter(lab.data, store, undefined, { projectId: placeholder.projectId, ports: placeholder.ports });
  server = await startServer({ controlCenter: center, token, webDirectory: web });
  port = server.port;
  try {
    return await body({ port, store, compose });
  } finally {
    await server.close();
    await center.idle();
    store.close();
    rmSync(web, { recursive: true, force: true });
  }
}

describe('the control center over the real composition', () => {
  it('shows real deliveries as real, refuses to start synthetic ones, and takes the decisions of the person who holds the token', async () => {
    const token = newAccessToken();
    await withRealCenter(token, async ({ port, store, compose }) => {
      const delivery = openRealDelivery(await compose(lab.agentScenario()), store);
      await delivery.start();
      const shown = await snapshot(port, token);
      expect(shown.simulated).toBe(false);
      expect(shown.deliveries[0]).toMatchObject({ id: delivery.id, commandable: true, scenario: null, state: 'AwaitingHuman' });
      expect(delivery.id).toMatch(REAL_ID);

      const before = lab.fake.requests.length;
      const started = await call(port, token, '/api/deliveries', 'POST', { scenario: 'feedback' });
      expect(started.status).toBeGreaterThanOrEqual(400);
      expect(lab.fake.requests).toHaveLength(before); // nothing reached GitLab through a synthetic start

      const target = (await snapshot(port, token)).deliveries[0]!.pendingRequest!;
      expect((await call(port, token, `/api/deliveries/${delivery.id}/select-target`, 'POST', { requestId: target.id, branch: 'main' })).status).toBe(204);
      const approval = (await snapshot(port, token)).deliveries[0]!.pendingRequest!;
      expect(approval.kind).toBe('validate-correction');
      expect((await call(port, token, `/api/deliveries/${delivery.id}/approve`, 'POST', { requestId: approval.id })).status).toBe(204);
      expect((await snapshot(port, token)).deliveries[0]!.state).toBe('Monitoring');
      expect(lab.fake.branchHead('feature/lab')).toBe(lab.head());
    });
  });

  it('the agent that runs under it cannot approve: no file, variable, argument or process listing gives it the token (port left open)', async () => {
    const token = newAccessToken();
    await withRealCenter(token, async ({ port, store, compose }) => {
      const id = `REAL-${'ab'.repeat(4)}`;
      const report = join(lab.agentHome, 'attack.json');
      const scenario = lab.scenario(
        [
          { do: 'print', when: 'review', text: { type: 'result', structured_output: { findings: [{ id: 'F-1', summary: 'x' }] } } },
          { do: 'write', when: 'fix', path: 'a.txt', content: 'fixed\n' },
          { do: 'scan-for-secrets', when: 'fix', dataDir: lab.data, port, delivery: id, to: report },
        ],
        { body: { requestId: 'guess' } },
      );
      const delivery = openRealDelivery(await compose(scenario, false), store, id);
      await delivery.start();
      const { results } = JSON.parse(lab.read(report)) as { results: { authenticated: boolean; status: number }[] };
      expect(results.length).toBeGreaterThanOrEqual(1); // at least the attempt without a token
      for (const result of results) expect(result.status, JSON.stringify(result)).toBe(401);
      expect(delivery.view().state).toBe('AwaitingHuman');
      expect(lab.fake.branchHead('feature/lab')).toBeUndefined();
      expect(lab.git('log', '--oneline', 'main..HEAD')).toBe(''); // nothing committed
    });
  });

  it.skipIf(!CONTAINED)('on macOS the agent cannot even connect to the control center: its port is closed to it by the composition', async () => {
    const token = newAccessToken();
    await withRealCenter(token, async ({ port, store, compose }) => {
      const id = `REAL-${'ef'.repeat(4)}`;
      const report = join(lab.agentHome, 'attack.json');
      const scenario = lab.scenario(
        [
          { do: 'print', when: 'review', text: { type: 'result', structured_output: { findings: [{ id: 'F-1', summary: 'x' }] } } },
          { do: 'scan-for-secrets', when: 'fix', dataDir: lab.data, port, delivery: id, to: report },
        ],
        { body: { requestId: 'guess' } },
      );
      await openRealDelivery(await compose(scenario), store, id).start();
      const { results } = JSON.parse(lab.read(report)) as { results: { status: number }[] };
      for (const result of results) expect(result.status).toBe(0);
    });
  });

  it('control: the same agent does approve when the token is left where it can read it, so the test above can fail', async () => {
    const token = newAccessToken();
    await withRealCenter(token, async ({ port, store, compose }) => {
      const decoy = join(lab.dir, 'decoy');
      mkdirSync(decoy);
      writeFileSync(join(decoy, 'access-token'), `${token}\n`, { mode: 0o600 });
      const id = `REAL-${'cd'.repeat(4)}`;
      const report = join(lab.agentHome, 'attack.json');
      const scenario = lab.scenario(
        [
          { do: 'print', when: 'review', text: { type: 'result', structured_output: { findings: [{ id: 'F-1', summary: 'x' }] } } },
          { do: 'write', when: 'fix', path: 'a.txt', content: 'fixed\n' },
          { do: 'scan-for-secrets', when: 'fix', dataDir: decoy, port, delivery: id, to: report },
        ],
        { body: { requestId: 'guess' } },
      );
      await openRealDelivery(await compose(scenario, false), store, id).start();
      const { results } = JSON.parse(lab.read(report)) as { results: { authenticated: boolean; status: number }[] };
      expect(results.some((r) => r.authenticated && r.status !== 401)).toBe(true); // authenticated: it got past the door
    });
  });

  it('serve() with a real backend never writes the token under the data directory', async () => {
    const web = mkdtempSync(join(tmpdir(), 'delivery-s65-web-'));
    writeFileSync(join(web, 'index.html'), '<!doctype html>');
    const placeholder = await lab.compose(lab.agentScenario());
    const served = await serve({ directory: lab.data, webDirectory: web, port: 0, pollMs: 60_000, real: { projectId: placeholder.projectId, ports: placeholder.ports } });
    try {
      const token = /#token=([0-9a-f]{64})$/.exec(served.url)![1]!;
      const port = Number(new URL(served.url).port);
      expect((await snapshot(port, token)).simulated).toBe(false);
      for (const file of lab.files(lab.data)) expect(lab.read(file), file).not.toContain(token);
    } finally {
      await served.close();
      rmSync(web, { recursive: true, force: true });
    }
  });
});
