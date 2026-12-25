/** Control center over real HTTP: exposure (ADR-010), decisions (AC-16) and recovery (AC-11). */
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { type IncomingMessage, request } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { FakeAgent, FakeGitLab } from '../src/adapters/fake/fakes.js';
import { SqliteStore } from '../src/adapters/sqlite/store.js';
import type { DeliveryDto, ScenarioId, StateSnapshot } from '../src/server/api.js';
import { ControlCenter } from '../src/server/control-center.js';
import { startServer } from '../src/server/http.js';
import { newAccessToken, removeLegacyToken } from '../src/server/serve.js';

const TOKEN = 'a'.repeat(64);

let directory: string;
let webDirectory: string;
let store: SqliteStore;
let center: ControlCenter;
let server: Awaited<ReturnType<typeof startServer>>;

async function boot() {
  store = new SqliteStore(directory);
  center = new ControlCenter(directory, store);
  server = await startServer({ controlCenter: center, token: TOKEN, webDirectory, heartbeatMs: 20 });
}

async function shutdown() {
  await server.close();
  await center.idle();
  store.close();
}

beforeEach(async () => {
  directory = mkdtempSync(join(tmpdir(), 'control-center-'));
  webDirectory = join(directory, 'web');
  mkdirSync(webDirectory);
  writeFileSync(join(webDirectory, 'index.html'), '<!doctype html>the page');
  writeFileSync(join(directory, 'secret.txt'), 'outside the web directory');
  await boot();
});

afterEach(async () => {
  await shutdown();
  rmSync(directory, { recursive: true, force: true });
});

interface Options {
  method?: string;
  /** A header set to undefined is not sent. */
  headers?: Record<string, string | undefined>;
  body?: unknown;
}

/** Plain node:http, because fetch does not let a test forge Host or Origin. */
function call(path: string, { method = 'GET', headers = {}, body }: Options = {}) {
  const defaults: Record<string, string | undefined> = {
    host: `127.0.0.1:${server.port}`,
    authorization: `Bearer ${TOKEN}`,
    ...(method === 'GET' ? {} : { origin: `http://127.0.0.1:${server.port}`, 'content-type': 'application/json' }),
    ...headers,
  };
  const sent = Object.fromEntries(Object.entries(defaults).filter(([, value]) => value !== undefined)) as Record<
    string,
    string
  >;
  return new Promise<{ status: number; headers: IncomingMessage['headers']; text: string }>((resolve, reject) => {
    const outgoing = request(
      { host: '127.0.0.1', port: server.port, path, method, headers: sent, setHost: false, agent: false },
      (response) => {
        let text = '';
        response.on('data', (chunk) => (text += chunk));
        response.on('end', () => resolve({ status: response.statusCode!, headers: response.headers, text }));
      },
    );
    outgoing.on('error', reject);
    if (body !== undefined) outgoing.write(typeof body === 'string' ? body : JSON.stringify(body));
    outgoing.end();
  });
}

const post = (path: string, body: unknown, headers?: Options['headers']) =>
  call(path, { method: 'POST', body, ...(headers ? { headers } : {}) });

async function snapshot(): Promise<StateSnapshot> {
  return JSON.parse((await call('/api/snapshot')).text) as StateSnapshot;
}

async function delivery(id: string): Promise<DeliveryDto> {
  return (await snapshot()).deliveries.find((candidate) => candidate.id === id)!;
}

async function start(scenario: ScenarioId): Promise<string> {
  const response = await post('/api/deliveries', { scenario });
  expect(response.status).toBe(201);
  return (JSON.parse(response.text) as { id: string }).id;
}

async function decide(id: string, type: string, extra: Record<string, unknown> = {}) {
  const current = await delivery(id);
  const body = ['resume', 'reconcile', 'cancel', 'complete'].includes(type)
    ? { revision: current.revision }
    : { requestId: current.pendingRequest!.id, ...extra };
  return post(`/api/deliveries/${id}/${type}`, body);
}

/** Starts a delivery and brings it to its first correction approval. */
async function awaitingApproval(scenario: ScenarioId = 'feedback'): Promise<string> {
  const id = await start(scenario);
  expect((await decide(id, 'select-target', { branch: 'main' })).status).toBe(204);
  await center.poll();
  expect((await delivery(id)).pendingRequest?.kind).toBe('validate-correction');
  return id;
}

const events = async (id: string, type: string) => (await delivery(id)).events.filter((e) => e.type === type).length;

describe('exposure', () => {
  it('listens on loopback only', () => {
    expect(server.address).toBe('127.0.0.1');
  });

  it('refuses a Host that is not this server, so a rebound DNS name gets nothing', async () => {
    for (const host of ['evil.example', `evil.example:${server.port}`, '127.0.0.1', '127.0.0.1:1', `[::1]:${server.port}`]) {
      for (const path of ['/', '/api/snapshot']) {
        const response = await call(path, { headers: { host } });
        expect([host, path, response.status]).toEqual([host, path, 403]);
        expect(response.text).not.toContain('the page');
      }
    }
    expect((await call('/', { headers: { host: `localhost:${server.port}` } })).status).toBe(200);
  });

  it('answers a malformed URL with the same Host check and headers, never a 500', async () => {
    for (const path of ['/api/%E0%A4%A', '//[', '/%E0%A4%A', '/api//[']) {
      for (const host of [`127.0.0.1:${server.port}`, 'evil.example']) {
        const response = await call(path, { headers: { host } });
        expect([path, host, response.status]).toEqual([path, host, host === 'evil.example' ? 403 : expect.any(Number)]);
        expect(response.status).toBeLessThan(500);
        expect(response.headers['x-frame-options']).toBe('DENY');
        expect(response.text).not.toContain('the page');
      }
    }
    expect((await call('/api/snapshot')).status).toBe(200);
  });

  it('refuses a foreign or opaque Origin, and a write without one, changing nothing', async () => {
    const origins = ['http://evil.example', 'null', `https://127.0.0.1:${server.port}`, 'http://127.0.0.1:1'];
    for (const origin of origins) {
      expect((await call('/api/snapshot', { headers: { origin } })).status).toBe(403);
      expect((await post('/api/deliveries', { scenario: 'feedback' }, { origin })).status).toBe(403);
    }
    expect((await post('/api/deliveries', { scenario: 'feedback' }, { origin: undefined })).status).toBe(403);
    expect((await snapshot()).deliveries).toEqual([]);
  });

  it('refuses writes that a cross-site form could send', async () => {
    for (const type of ['text/plain', 'application/x-www-form-urlencoded', 'multipart/form-data', undefined]) {
      const response = await post('/api/deliveries', '{"scenario":"feedback"}', { 'content-type': type });
      expect(response.status).toBe(415);
    }
    expect((await snapshot()).deliveries).toEqual([]);
  });

  it('never grants a preflight', async () => {
    const response = await call('/api/deliveries', {
      method: 'OPTIONS',
      headers: { origin: 'http://evil.example', 'access-control-request-method': 'POST' },
    });
    expect(response.status).toBe(403);
    expect(Object.keys(response.headers).filter((name) => name.startsWith('access-control'))).toEqual([]);
  });

  it('requires the token for every read, stream and write', async () => {
    const wrong = [undefined, '', TOKEN, `Bearer ${TOKEN.slice(1)}`, `Bearer ${TOKEN}a`, 'Bearer ' + 'b'.repeat(64)];
    for (const authorization of wrong) {
      for (const path of ['/api/snapshot', '/api/events', '/api/unknown', `/api/snapshot?token=${TOKEN}`]) {
        expect((await call(path, { headers: { authorization } })).status).toBe(401);
      }
      expect((await post('/api/deliveries', { scenario: 'feedback' }, { authorization })).status).toBe(401);
    }
    expect((await snapshot()).deliveries).toEqual([]);
  });

  it('does not let another spelling of the URL skip the token', async () => {
    await start('feedback');
    for (const path of ['/%61pi/snapshot', '/api/%73napshot', '//api/snapshot', '/API/snapshot', '/x/../api/snapshot']) {
      const response = await call(path, { headers: { authorization: undefined } });
      expect(response.text).not.toContain('SIM-');
    }
  });

  it('serves only the web client', async () => {
    for (const path of ['/../secret.txt', '/%2e%2e/secret.txt', '/..%2fsecret.txt', '/%2e%2e%2fsecret.txt']) {
      expect((await call(path)).text).not.toContain('outside the web directory');
    }
    expect((await call('/deliveries/SIM-00000000')).text).toContain('the page');
    expect((await call('/missing.js')).status).toBe(404);
  });

  it('sends restrictive headers and never echoes the token', async () => {
    const page = await call('/');
    expect(page.headers['content-security-policy']).toContain("default-src 'self'");
    expect(page.headers['content-security-policy']).toContain("frame-ancestors 'none'");
    expect(page.headers['referrer-policy']).toBe('no-referrer');
    expect(page.headers['x-content-type-options']).toBe('nosniff');
    expect(page.text).not.toContain(TOKEN);
  });

  it('rejects malformed, oversized and unexpected input', async () => {
    const id = await start('feedback');
    const requestId = (await delivery(id)).pendingRequest!.id;
    const bad: [string, unknown][] = [
      ['/api/deliveries', {}],
      ['/api/deliveries', { scenario: 'nope' }],
      ['/api/deliveries', { scenario: 'feedback', extra: 1 }],
      ['/api/deliveries', 'not json'],
      [`/api/deliveries/${id}/select-target`, { requestId, branch: 42 }],
      [`/api/deliveries/${id}/select-target`, { requestId }],
      [`/api/deliveries/${id}/reject`, { requestId, feedback: '   ' }],
      [`/api/deliveries/${id}/reject`, { requestId, feedback: 'x'.repeat(2001) }],
      [`/api/deliveries/${id}/cancel`, { revision: '1' }],
    ];
    for (const [path, body] of bad) expect([path, (await post(path, body)).status]).toEqual([path, 400]);
    const huge = await post(`/api/deliveries/${id}/approve`, { requestId: 'x'.repeat(20_000) });
    expect(huge.status).toBe(413);
    expect((await delivery(id)).state).toBe('AwaitingHuman');
  });

  it('knows no delivery outside the store, whatever the id looks like', async () => {
    for (const id of ['SIM-00000000', '..%2f..%2fsecret', '__proto__']) {
      expect((await post(`/api/deliveries/${id}/cancel`, { revision: 0 })).status).toBe(404);
    }
  });

  it('keeps the token in memory only: new at every start, never in the data directory', () => {
    const token = newAccessToken();
    expect(token).toMatch(/^[0-9a-f]{64}$/);
    expect(newAccessToken()).not.toBe(token);
    writeFileSync(join(directory, 'access-token'), `${token}\n`);
    removeLegacyToken(directory);
    expect(existsSync(join(directory, 'access-token'))).toBe(false);
  });
});

describe('decisions from the browser', () => {
  it('takes a synthetic delivery from target choice to completed', async () => {
    const id = await awaitingApproval();
    expect((await decide(id, 'reject', { feedback: 'still fails' })).status).toBe(204);
    expect((await delivery(id)).pendingRequest?.kind).toBe('validate-correction');
    expect((await decide(id, 'approve')).status).toBe(204);
    await center.poll();
    expect((await delivery(id)).state).toBe('MergeReady');
    expect((await decide(id, 'complete')).status).toBe(204);
    const done = await delivery(id);
    expect(done.state).toBe('Completed');
    expect(done.events.find((e) => e.type === 'FunctionalApprovalRejected')?.detail).toBe('still fails');
  });

  it('applies a decision once, even when two arrive together (AC-16)', async () => {
    const id = await awaitingApproval();
    const requestId = (await delivery(id)).pendingRequest!.id;
    const both = await Promise.all([1, 2].map(() => post(`/api/deliveries/${id}/approve`, { requestId })));
    expect(both.map((r) => r.status).sort()).toEqual([204, 409]);
    expect((await post(`/api/deliveries/${id}/reject`, { requestId, feedback: 'late' })).status).toBe(409);
    expect(await events(id, 'FunctionalApprovalGranted')).toBe(1);
    expect(await events(id, 'FunctionalApprovalRejected')).toBe(0);
  });

  it('refuses a command based on a stale view', async () => {
    const id = await start('feedback');
    const { revision } = await delivery(id);
    await decide(id, 'select-target', { branch: 'main' });
    const response = await post(`/api/deliveries/${id}/cancel`, { revision });
    expect(response.status).toBe(409);
    expect((await delivery(id)).state).toBe('Monitoring');
    expect((await decide(id, 'cancel')).status).toBe(204);
    expect((await delivery(id)).state).toBe('Cancelled');
  });

  it('pauses on a silent reviewer and resumes on request', async () => {
    const id = await start('silent-reviewer');
    await decide(id, 'select-target', { branch: 'main' });
    for (let i = 0; i < 4 && (await delivery(id)).state !== 'Paused'; i += 1) await center.poll();
    expect((await delivery(id)).state).toBe('Paused');
    expect((await decide(id, 'resume')).status).toBe(204);
    expect((await delivery(id)).state).toBe('Monitoring');
  });

  it('reconciles a blocked delivery only when asked', async () => {
    const id = await start('blocked-checks');
    expect((await delivery(id)).state).toBe('Blocked');
    await center.poll();
    expect((await delivery(id)).state).toBe('Blocked');
    expect((await decide(id, 'reconcile')).status).toBe(204);
    expect((await delivery(id)).pendingRequest?.kind).toBe('select-target');
  });

  it('asks before exceeding the correction limit', async () => {
    const id = await awaitingApproval('repeated-findings');
    for (let cycle = 1; cycle <= 5; cycle += 1) {
      expect((await decide(id, 'approve')).status).toBe(204);
      await center.poll();
    }
    expect((await delivery(id)).pendingRequest?.kind).toBe('allow-more-corrections');
    expect((await decide(id, 'allow-more-corrections')).status).toBe(204);
    await center.poll();
    expect((await delivery(id)).cycle).toBe(6);
  });
});

/** Reads server-sent events until `until` is satisfied, then disconnects. */
async function stream(until: (event: string, data: StateSnapshot) => boolean, onOpen?: () => Promise<unknown>) {
  const controller = new AbortController();
  const response = await fetch(`http://127.0.0.1:${server.port}/api/events`, {
    headers: { authorization: `Bearer ${TOKEN}` },
    signal: controller.signal,
  });
  const reader = response.body!.pipeThrough(new TextDecoderStream()).getReader();
  let buffered = '';
  let opened = false;
  try {
    for (;;) {
      const { value, done } = await reader.read();
      if (done) throw new Error('stream ended');
      buffered += value;
      const messages = buffered.split('\n\n');
      buffered = messages.pop()!;
      for (const message of messages) {
        const [, event, data] = /^event: (.*)\ndata: (.*)$/.exec(message)!;
        const parsed = JSON.parse(data!) as StateSnapshot;
        if (until(event!, parsed)) return parsed;
        if (!opened && onOpen) {
          opened = true;
          await onOpen();
        }
      }
    }
  } finally {
    controller.abort();
  }
}

describe('live state (AC-11)', () => {
  it('pushes changes and heartbeats to a connected client', async () => {
    const pushed = await stream(
      (event, data) => event === 'state' && data.deliveries[0]?.state === 'AwaitingHuman',
      () => start('feedback'),
    );
    expect(pushed.simulated).toBe(true);
    await stream((event) => event === 'heartbeat');
  });

  it('gives the full state and history to a client that reconnects after missing changes', async () => {
    const id = await start('feedback');
    const before = await stream((event) => event === 'state');
    await decide(id, 'select-target', { branch: 'main' });
    const after = await stream((event) => event === 'state');
    expect(after.deliveries[0]!.events.length).toBeGreaterThan(before.deliveries[0]!.events.length);
    expect(after.deliveries[0]!.state).toBe('Monitoring');
  });

  it('recovers state, history and the pending decision after a server restart', async () => {
    const id = await awaitingApproval();
    const before = await delivery(id);
    await shutdown();
    await boot();
    const after = await delivery(id);
    expect(after.events).toEqual(before.events);
    expect(after.pendingRequest).toEqual(before.pendingRequest);
    expect(after.scenario).toBe('feedback');
    expect((await decide(id, 'approve')).status).toBe(204);
    await center.poll();
    expect((await delivery(id)).state).toBe('MergeReady');
  });

  it('does not call work started by a poll interrupted', async () => {
    let release = () => {};
    const gate = new Promise<void>((resolve) => (release = resolve));
    const original = FakeAgent.prototype.fix;
    const slow = vi.spyOn(FakeAgent.prototype, 'fix').mockImplementation(async function (this: FakeAgent, ...args) {
      await gate;
      return original.apply(this, args);
    });
    try {
      const id = await start('feedback');
      await decide(id, 'select-target', { branch: 'main' });
      const polling = center.poll();
      await vi.waitFor(() => expect(slow).toHaveBeenCalled());
      expect(await delivery(id)).toMatchObject({ state: 'Active', interrupted: false });
      release();
      await polling;
    } finally {
      slow.mockRestore();
    }
  });

  it('gives each subscriber the current state, then only what changes for it', async () => {
    const id = await start('feedback');
    await decide(id, 'select-target', { branch: 'main' });
    await decide(id, 'cancel');
    const seen: StateSnapshot[] = [];
    const unsubscribe = center.subscribe((state) => seen.push(state));
    await center.poll();
    await new Promise((resolve) => setImmediate(resolve));
    expect(seen).toHaveLength(1);
    await start('feedback');
    await new Promise((resolve) => setImmediate(resolve));
    expect(seen.at(-1)!.deliveries).toHaveLength(2);
    unsubscribe();
  });

  it('keeps serving when one synthetic world is damaged', async () => {
    const damaged = await start('feedback');
    const healthy = await start('feedback');
    await shutdown();
    writeFileSync(join(directory, 'worlds', `${damaged}.json`), 'not json');
    await boot();
    expect(await delivery(damaged)).toMatchObject({ commandable: false, scenario: null });
    expect(await delivery(healthy)).toMatchObject({ commandable: true });
    expect((await post(`/api/deliveries/${damaged}/cancel`, { revision: 2 })).status).toBe(409);
  });

  it('keeps serving the other deliveries when a stored record is unreadable', async () => {
    const healthy = await start('feedback');
    const errors = vi.spyOn(console, 'error').mockImplementation(() => {});
    await shutdown();
    const db = new DatabaseSync(join(directory, 'deliveries.sqlite'));
    db.prepare('INSERT INTO deliveries (id, version, record) VALUES (?, ?, ?)').run('BAD-schema', 1, '{"schema":99}');
    db.prepare('INSERT INTO deliveries (id, version, record) VALUES (?, ?, ?)').run('BAD-json', 1, '{not json');
    db.close();
    await boot();
    try {
      const snapshotResponse = await call('/api/snapshot');
      expect(snapshotResponse.status).toBe(200);
      expect((JSON.parse(snapshotResponse.text) as StateSnapshot).deliveries.map((d) => d.id)).toEqual([healthy]);
      await expect(center.poll()).resolves.toBeUndefined();
      expect((await decide(healthy, 'select-target', { branch: 'main' })).status).toBe(204);
      expect(errors).toHaveBeenCalled();
    } finally {
      errors.mockRestore();
    }
  });

  it('does not report completion when the evidence no longer allows it', async () => {
    const id = await awaitingApproval();
    expect((await decide(id, 'approve')).status).toBe(204);
    await center.poll();
    expect((await delivery(id)).state).toBe('MergeReady');
    await shutdown();
    // Replays the finding the evidence had before it passed.
    const file = join(directory, 'worlds', `${id}.json`);
    const world = JSON.parse(readFileSync(file, 'utf8')) as { scriptsLeft: number };
    writeFileSync(file, JSON.stringify({ ...world, scriptsLeft: 2 }));
    await boot();
    const response = await decide(id, 'complete');
    expect(response.status).toBe(409);
    expect(response.text).toContain('not completed');
    expect((await delivery(id)).state).not.toBe('Completed');
    expect(await events(id, 'DeliveryCompleted')).toBe(0);
  });

  it('does not let one read that never answers stop the others or the shutdown', async () => {
    await shutdown();
    store = new SqliteStore(directory);
    center = new ControlCenter(directory, store, 100);
    server = await startServer({ controlCenter: center, token: TOKEN, webDirectory, heartbeatMs: 20 });
    const errors = vi.spyOn(console, 'error').mockImplementation(() => {});
    const original = FakeGitLab.prototype.getEvidence;
    let calls = 0;
    const never = vi.spyOn(FakeGitLab.prototype, 'getEvidence').mockImplementation(function (this: FakeGitLab) {
      calls += 1;
      return calls === 1 ? new Promise(() => {}) : original.call(this);
    });
    try {
      const ids = [await start('feedback'), await start('feedback')];
      for (const id of ids) await decide(id, 'select-target', { branch: 'main' });
      calls = 0;
      await center.poll();
      expect(calls).toBe(2); // both were read; the one that hung did not hold back the other
      expect(errors.mock.calls.flat().join(' ')).toContain('no answer within 100 ms');
      calls = 0;
      await center.poll();
      expect(calls).toBe(0); // the other now awaits a person; the one still hanging is not asked again
      await center.idle(); // would never return if a hung read held the queue
    } finally {
      never.mockRestore();
      errors.mockRestore();
    }
  });

  it('shuts down while a client is still connected', async () => {
    const response = await fetch(`http://127.0.0.1:${server.port}/api/events`, {
      headers: { authorization: `Bearer ${TOKEN}` },
    });
    const reader = response.body!.getReader();
    await reader.read();
    await shutdown();
    await boot();
    await reader.cancel().catch(() => undefined);
  });
});
