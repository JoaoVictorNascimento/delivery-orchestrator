/** S7.0: the shared contracts that later slices build on. */
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { request } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { parseClaudeUsage, parseFindings } from '../src/adapters/agent/answer.js';
import { AgentFailure } from '../src/adapters/agent/errors.js';
import { contained } from '../src/adapters/agent/contained.js';
import { fixPrompt, reviewPrompt } from '../src/adapters/agent/prompt.js';
import { AGENT_PROVIDERS, createAgent } from '../src/adapters/agent/provider.js';
import { createFakeWorld, MemoryStore, passing } from '../src/adapters/fake/fakes.js';
import { SqliteStore } from '../src/adapters/sqlite/store.js';
import { Delivery, MAX_EXECUTIONS, readRecord } from '../src/application/orchestrator.js';
import { parseRealConfig, RealConfigRefused } from '../src/composition/config.js';
import { evaluateReadiness, type Finding } from '../src/domain/readiness.js';
import { ControlCenter } from '../src/server/control-center.js';
import { startServer } from '../src/server/http.js';
import { enUS } from '../web/src/i18n/en-US.js';
import { Sandbox } from './agent-helpers.js';
import { Lab } from './real-helpers.js';

describe('execution record', () => {
  let box: Sandbox;
  beforeEach(() => {
    box = new Sandbox();
  });
  afterEach(() => box.dispose());

  it('a review carries provider, model, timing, outcome and normalized usage', async () => {
    const answer = { findings: [], model: 'synthetic-model', usage: { input_tokens: 5, output_tokens: 7, cache_read_input_tokens: 2 }, total_cost_usd: 0.25 };
    const { findings, execution } = await box.agent([{ do: 'print', text: answer }]).review();
    expect(findings).toEqual([]);
    expect(execution).toMatchObject({
      provider: 'claude',
      version: null,
      model: 'synthetic-model',
      outcome: 'completed',
      rawUsage: { input_tokens: 5, output_tokens: 7, cache_read_input_tokens: 2 },
      usage: { inputTokens: 5, outputTokens: 7, cacheReadTokens: 2, cacheWriteTokens: null, costUsd: 0.25 },
    });
    expect(execution.finishedAt).toBeGreaterThanOrEqual(execution.startedAt);
    expect(execution.durationMs).toBe(execution.finishedAt - execution.startedAt);
  });

  it('missing usage is null, never 0, and the configured model is the fallback', async () => {
    const { execution } = await box.agent([{ do: 'print', text: { findings: [] } }], { model: 'configured' }).review();
    expect(execution).toMatchObject({ model: 'configured', rawUsage: null, usage: null });
  });

  it('a fix carries an execution too', async () => {
    const { execution } = await box.agent([{ do: 'write', path: 'app.txt', content: 'x\n' }]).fix([{ id: 'F', summary: 's' }]);
    expect(execution).toMatchObject({ provider: 'claude', outcome: 'completed', usage: null });
  });

  it('a failed run attaches a failed execution to the failure', async () => {
    const failure = await box.agent([{ do: 'exit', code: 3 }]).review().catch((error: unknown) => error);
    expect(failure).toBeInstanceOf(AgentFailure);
    expect((failure as AgentFailure).execution).toMatchObject({ outcome: 'failed', provider: 'claude', usage: null });
  });

  it('cleans the model and keeps only bounded primitives of the raw usage', () => {
    const parsed = parseClaudeUsage(
      JSON.stringify({
        modelUsage: { ['m\u0007odel' + 'x'.repeat(300)]: {} },
        usage: { input_tokens: 1, note: 'a\u0000b'.repeat(80), nested: { deep: 1 }, list: [1], ['k'.repeat(100)]: 2 },
      }),
    );
    expect(parsed.model).toHaveLength(100);
    expect(parsed.model).not.toMatch(/\u0007/);
    const raw = parsed.rawUsage as Record<string, unknown>;
    expect(Object.keys(raw)).toEqual(['input_tokens', 'note', 'k'.repeat(40)]);
    expect(String(raw['note'])).not.toMatch(/\u0000/);
    expect(String(raw['note']).length).toBeLessThanOrEqual(100);
    expect(parseClaudeUsage(JSON.stringify({ usage: Object.fromEntries(Array.from({ length: 20 }, (_, i) => [`k${i}`, 'v'.repeat(100)])) })).rawUsage).toBeNull();
  });

  it('parses usage defensively: malformed values are null', () => {
    expect(parseClaudeUsage('not json')).toEqual({ model: null, rawUsage: null, usage: null });
    expect(parseClaudeUsage('[]').usage).toBeNull();
    expect(parseClaudeUsage(JSON.stringify({ usage: { input_tokens: -1, output_tokens: 'x' } })).usage).toEqual({
      inputTokens: null, outputTokens: null, cacheReadTokens: null, cacheWriteTokens: null, costUsd: null,
    });
  });

  it('the orchestrator keeps executions in the delivery record, bounded and readable', async () => {
    const world = createFakeWorld(new MemoryStore());
    world.agent.initialFindings = [{ id: 'F-1', summary: 'x' }];
    const delivery = new Delivery('D-1', 'P-1', world.ports);
    await delivery.start();
    const stored = world.ports.store.load('D-1')!.record as { schema: number; executions: { kind: string; execution: { provider: string } }[] };
    expect(stored.schema).toBe(2);
    expect(stored.executions.map((entry) => [entry.kind, entry.execution.provider])).toEqual([['review', 'fake'], ['fix', 'fake']]);
  });
});

describe('failed runs and the cap', () => {
  const failing = (world: ReturnType<typeof createFakeWorld>, calls: { review?: unknown; fix?: unknown }) => {
    const execution = { provider: 'fake', version: null, model: null, startedAt: 1, finishedAt: 2, durationMs: 1, outcome: 'failed', rawUsage: null, usage: null };
    if (calls.review) world.agent.review = async () => { throw Object.assign(new Error('timed out'), { execution }); };
    if (calls.fix) world.agent.fix = async () => { throw Object.assign(new Error('exit 3'), { execution }); };
  };

  it('a failed review is recorded with the block', async () => {
    const world = createFakeWorld(new MemoryStore());
    failing(world, { review: true });
    const delivery = new Delivery('D-1', 'P-1', world.ports);
    await expect(delivery.start()).rejects.toThrow('timed out');
    const stored = world.ports.store.load('D-1')!.record as { state: string; executions: { kind: string; execution: { outcome: string } }[] };
    expect(stored.state).toBe('Blocked');
    expect(stored.executions.map((e) => [e.kind, e.execution.outcome])).toEqual([['review', 'failed']]);
  });

  it('a failed fix is recorded after the successful review', async () => {
    const world = createFakeWorld(new MemoryStore());
    world.agent.initialFindings = [{ id: 'F', summary: 's' }];
    failing(world, { fix: true });
    await expect(new Delivery('D-1', 'P-1', world.ports).start()).rejects.toThrow('exit 3');
    const stored = world.ports.store.load('D-1')!.record as { executions: { kind: string; execution: { outcome: string } }[] };
    expect(stored.executions.map((e) => [e.kind, e.execution.outcome])).toEqual([['review', 'completed'], ['fix', 'failed']]);
  });

  it('an error without an execution adds nothing', async () => {
    const world = createFakeWorld(new MemoryStore());
    world.agent.review = async () => { throw new Error('plain'); };
    await expect(new Delivery('D-1', 'P-1', world.ports).start()).rejects.toThrow('plain');
    expect((world.ports.store.load('D-1')!.record as { executions: unknown[] }).executions).toEqual([]);
  });

  it('counts what the cap drops, and old records start at zero', async () => {
    const store = new MemoryStore();
    const world = createFakeWorld(store);
    const delivery = new Delivery('D-1', 'P-1', world.ports);
    await delivery.start();
    const record = store.load('D-1')!;
    const full = { ...(record.record as object), executions: Array.from({ length: MAX_EXECUTIONS }, () => ({ at: 0, kind: 'fix', cycle: 0, execution: {} })), executionsDropped: 5 };
    store.save('D-1', record.version, full);
    world.agent.initialFindings = [{ id: 'F', summary: 's' }];
    const again = new Delivery('D-2', 'P-1', world.ports);
    await again.start();
    expect((store.load('D-2')!.record as { executionsDropped: number }).executionsDropped).toBe(0);
    expect(readRecord('D-1', { ...(record.record as object), executionsDropped: undefined }).executionsDropped).toBe(0);
    expect(readRecord('D-1', { ...(record.record as object), schema: 1 }).executionsDropped).toBe(0);
    expect(readRecord('D-1', full).executionsDropped).toBe(5);
  });
});

describe('Finding', () => {
  it('stays valid with only id and summary, and optional fields survive readiness', () => {
    const plain: Finding = { id: 'a', summary: 'b' };
    const rich: Finding = { id: 'c', summary: 'd', severity: 'high', file: 'src/x.ts', line: 3, source: 'agent-review', disposition: 'open' };
    const readiness = evaluateReadiness(
      { ...passing({ revision: 'r', target: 't' }), review: { status: 'changes-requested', revision: 'r', findings: [plain, rich] } },
      { revision: 'r', target: 't' },
    );
    expect(readiness.actionable).toEqual([plain, rich]);
  });

  it('the answer parser behaves as before: unknown extra fields are dropped', () => {
    const answer = JSON.stringify({ findings: [{ id: 'a', summary: 'b', severity: 'high', file: '../../etc/passwd' }] });
    expect(parseFindings(answer)).toEqual([{ id: 'a', summary: 'b' }]);
  });
});

describe('shared prompt and answer files', () => {
  it('build the same prompts', () => {
    expect(reviewPrompt()).toContain('Review the uncommitted changes');
    const prompt = fixPrompt([{ id: 'F\u0007', summary: 'x'.repeat(900) }], 'no\u0000pe');
    expect(prompt).toContain('<findings-data>\n[{"id":"F","summary":"' + 'x'.repeat(500) + '"}]\n</findings-data>');
    expect(prompt).toContain('"nope"');
  });
});

describe('agent.provider', () => {
  let lab: Lab;
  beforeEach(async () => {
    lab = await Lab.create();
  });
  afterEach(() => lab.dispose());

  it('only claude exists, and it is the default', () => {
    expect(AGENT_PROVIDERS).toEqual(['claude']);
    expect(parseRealConfig(lab.config()).agent.provider).toBe('claude');
    expect(parseRealConfig({ ...lab.config(), agent: { ...(lab.config()['agent'] as object), provider: 'claude' } }).agent.provider).toBe('claude');
  });

  it('refuses an unknown provider with a message naming the key', () => {
    const config = { ...lab.config(), agent: { ...(lab.config()['agent'] as object), provider: 'codex' } };
    expect(() => parseRealConfig(config)).toThrow(RealConfigRefused);
    expect(() => parseRealConfig(config)).toThrow(/agent\.provider.*"codex"/);
    expect(() => parseRealConfig({ ...config, agent: { ...(config.agent as object), provider: 7 } })).toThrow(/agent\.provider/);
    expect(() => createAgent('cursor', {} as never)).toThrow(/agent\.provider.*"cursor"/);
  });

  it('contained() returns a provider-neutral agent and refuses an unknown provider before building anything', () => {
    expect(() => contained({ binary: process.execPath, root: lab.root, runsDirectory: lab.runs, home: lab.agentHome, dataDirectory: lab.data, checks: [], allowUncontained: true, provider: 'x' })).toThrow(/agent\.provider/);
    const composed = contained({ binary: process.execPath, root: lab.root, runsDirectory: lab.runs, home: lab.agentHome, dataDirectory: lab.data, checks: [], allowUncontained: true });
    expect(composed.agent.provider).toBe('claude');
    expect(typeof composed.agent.verifyIntegrity).toBe('function');
  });
});

describe('screen routes and locale files', () => {
  let directory: string;
  let store: SqliteStore;
  let center: ControlCenter;
  let server: Awaited<ReturnType<typeof startServer>>;
  const TOKEN = 'b'.repeat(64);
  const SCREENS = ['history', 'usage', 'report', 'findings', 'projects', 'learning'] as const;

  beforeEach(async () => {
    directory = mkdtempSync(join(tmpdir(), 'delivery-s70-routes-'));
    const web = join(directory, 'web');
    mkdirSync(web);
    writeFileSync(join(web, 'index.html'), '<!doctype html>x');
    store = new SqliteStore(directory);
    center = new ControlCenter(directory, store);
    server = await startServer({ controlCenter: center, token: TOKEN, webDirectory: web, heartbeatMs: 20 });
  });
  afterEach(async () => {
    await server.close();
    await center.idle();
    store.close();
    rmSync(directory, { recursive: true, force: true });
  });

  const get = (path: string, token: string | undefined) =>
    new Promise<{ status: number; text: string }>((resolve, reject) => {
      const outgoing = request(
        { host: '127.0.0.1', port: server.port, path, headers: { host: `127.0.0.1:${server.port}`, ...(token ? { authorization: `Bearer ${token}` } : {}) }, setHost: false, agent: false },
        (response) => {
          let text = '';
          response.on('data', (chunk) => (text += chunk));
          response.on('end', () => resolve({ status: response.statusCode!, text }));
        },
      );
      outgoing.on('error', reject);
      outgoing.end();
    });

  it.each(SCREENS)('%s answers an empty DTO marked unavailable, and only with the token', async (screen) => {
    const ok = await get(`/api/${screen}`, TOKEN);
    expect(ok.status).toBe(200);
    expect(JSON.parse(ok.text)).toMatchObject({ available: false });
    expect((await get(`/api/${screen}`, undefined)).status).toBe(401);
  });

  it('each future screen has its own locale entry, and the existing ones are unchanged', () => {
    for (const screen of SCREENS) expect(enUS.screens[screen].title).toEqual(expect.any(String));
    expect(enUS.nav.overview).toBe('Overview');
  });

  it('the existing snapshot still works', async () => {
    const snapshot = await get('/api/snapshot', TOKEN);
    expect(JSON.parse(snapshot.text)).toMatchObject({ simulated: true, deliveries: [] });
  });
});
