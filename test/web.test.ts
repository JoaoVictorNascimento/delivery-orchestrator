/** Control center client logic: staleness and recovery (AC-11), theme (AC-16), derivations. */
import { readFileSync } from 'node:fs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { DeliveryDto, StateSnapshot } from '../src/server/api.js';
import { enUS } from '../web/src/i18n/en-US.js';
import { connect, type ConnectionStatus, parseEvents, SILENCE_MS } from '../web/src/lib/connection.js';
import { actionItems, currentStage, decisions, stageStatus } from '../web/src/lib/model.js';
import { isLocked, pruneLocks, targetOf } from '../web/src/lib/decided.js';
import { isDark, readTheme, saveTheme } from '../web/src/lib/theme.js';

const delivery = (over: Partial<DeliveryDto>, events: string[] = []): DeliveryDto => ({
  id: 'SIM-00000001',
  projectId: 'synthetic-project',
  version: 1,
  state: 'Active',
  cycle: 0,
  target: undefined,
  publishedRevision: undefined,
  mergeRequest: undefined,
  pendingRequest: undefined,
  readiness: undefined,
  reason: undefined,
  interrupted: false,
  events: events.map((type, at) => ({ at, type, detail: '' })),
  revision: events.length,
  scenario: 'feedback',
  busy: false,
  commandable: true,
  ...over,
});

describe('live connection', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  /** A server whose streams the test feeds by hand. */
  function fakeServer() {
    const streams: ReadableStreamDefaultController<Uint8Array>[] = [];
    let status = 200;
    const request = (async (_url: unknown, init: { signal: AbortSignal }) => {
      if (status !== 200) return new Response(null, { status });
      const body = new ReadableStream<Uint8Array>({
        start(controller) {
          streams.push(controller);
          init.signal.addEventListener('abort', () => {
            try {
              controller.error(new Error('aborted'));
            } catch {
              // already closed
            }
          });
        },
      });
      return new Response(body);
    }) as typeof fetch;
    const send = (text: string) => streams.at(-1)!.enqueue(new TextEncoder().encode(text));
    return { request, streams, send, refuse: (code: number) => (status = code) };
  }

  function client(server: ReturnType<typeof fakeServer>) {
    const statuses: ConnectionStatus[] = [];
    const states: StateSnapshot[] = [];
    const stop = connect({
      token: 't',
      fetch: server.request,
      silenceMs: 100,
      retryMs: 10,
      onStatus: (status) => statuses.at(-1) !== status && statuses.push(status),
      onState: (state) => states.push(state),
    });
    return { statuses, states, stop };
  }

  const state = (n: number) => `event: state\ndata: {"simulated":true,"deliveries":[],"n":${n}}\n\n`;
  const tick = (ms = 1) => vi.advanceTimersByTimeAsync(ms);

  it('keeps incomplete messages until the rest arrives', () => {
    const first = parseEvents('event: state\ndata: {}\n\nevent: heart');
    expect(first.events).toEqual([{ event: 'state', data: '{}' }]);
    expect(parseEvents(`${first.rest}beat\ndata: {}\n\n`).events).toEqual([{ event: 'heartbeat', data: '{}' }]);
  });

  it('signals a lost connection and recovers the state on reconnect', async () => {
    const server = fakeServer();
    const { statuses, states, stop } = client(server);
    await tick();
    server.send(state(1));
    await tick();
    expect(statuses).toEqual(['connecting', 'live']);
    server.streams[0]!.close();
    await tick();
    expect(statuses.at(-1)).toBe('disconnected');
    await tick(20);
    server.send('event: heartbeat\ndata: {}\n\n');
    await tick();
    expect(statuses.at(-1)).toBe('disconnected'); // old state is not made current by a heartbeat
    server.send(state(2));
    await tick();
    expect(statuses.at(-1)).toBe('live');
    expect(states).toHaveLength(2);
    stop();
  });

  it('treats silence as disconnection', async () => {
    const server = fakeServer();
    const { statuses, stop } = client(server);
    await tick();
    server.send(state(1));
    await tick(80);
    server.send('event: heartbeat\ndata: {}\n\n');
    await tick(80);
    expect(statuses.at(-1)).toBe('live');
    await tick(25);
    expect(statuses.at(-1)).toBe('disconnected');
    stop();
  });

  it('flags a stalled server within the NFR-07 target of a few seconds', async () => {
    expect(SILENCE_MS).toBeLessThanOrEqual(3000);
    const server = fakeServer();
    const statuses: ConnectionStatus[] = [];
    const stop = connect({
      token: 't',
      fetch: server.request,
      onStatus: (status) => statuses.at(-1) !== status && statuses.push(status),
      onState: () => {},
    });
    await tick();
    server.send(state(1));
    await tick(SILENCE_MS - 100);
    expect(statuses.at(-1)).toBe('live');
    await tick(200);
    expect(statuses.at(-1)).toBe('disconnected');
    stop();
  });

  it('stops retrying when the token is refused', async () => {
    const server = fakeServer();
    server.refuse(401);
    const { statuses, stop } = client(server);
    await tick(1000);
    expect(statuses).toEqual(['connecting', 'unauthorized']);
    expect(server.streams).toHaveLength(0);
    stop();
  });
});

describe('theme preference', () => {
  it('is retained and defaults to the system preference', () => {
    const values = new Map<string, string>();
    const storage = {
      getItem: (key: string) => values.get(key) ?? null,
      setItem: (key: string, value: string) => void values.set(key, value),
    };
    expect(readTheme(storage)).toBe('system');
    saveTheme(storage, 'dark');
    expect(readTheme(storage)).toBe('dark');
    expect([isDark('system', true), isDark('system', false), isDark('light', true)]).toEqual([true, false, false]);
  });

  it('applies the same key before the first paint', () => {
    expect(readFileSync('web/public/theme-init.js', 'utf8')).toContain("'delivery-theme'");
  });
});

describe('derivations', () => {
  const pending = { id: 'SIM-00000001-action-1', kind: 'select-target', options: ['main'] } as const;

  it('offers each pending request once, under its request id', () => {
    const items = actionItems([delivery({ state: 'AwaitingHuman', pendingRequest: pending })]);
    expect(items).toMatchObject([{ id: pending.id, kind: 'select-target', required: true }]);
  });

  it('offers nothing while a command runs or without a synthetic world', () => {
    expect(actionItems([delivery({ state: 'Paused', busy: true })])).toEqual([]);
    expect(actionItems([delivery({ state: 'Paused', commandable: false })])).toEqual([]);
  });

  it('asks to reconcile interrupted work and keeps merge ready optional', () => {
    const items = actionItems([
      delivery({ id: 'a', state: 'MergeReady' }),
      delivery({ id: 'b', state: 'Blocked', interrupted: true }),
      delivery({ id: 'c', state: 'Paused' }),
    ]);
    expect(items.map((item) => item.kind)).toEqual(['reconcile', 'resume', 'complete']);
    expect(items.at(-1)!.required).toBe(false);
  });

  it('places a delivery in the workflow from its history', () => {
    const published = ['DeliveryStarted', 'TargetSelected', 'PublicationConfirmed', 'CorrectionStarted'];
    expect(currentStage(delivery({}, ['DeliveryStarted']))).toBe('prepare');
    expect(currentStage(delivery({}, published))).toBe('correction');
    expect(currentStage(delivery({}, [...published, 'FunctionalApprovalGranted']))).toBe('republication');
    const blocked = delivery({ state: 'Blocked', interrupted: true }, ['DeliveryStarted', 'DeliveryBlocked']);
    expect(stageStatus(blocked, 'prepare')).toBe('blocked');
    expect(stageStatus(blocked, 'publication')).toBe('not-reached');
  });

  it('lists audited decisions newest first', () => {
    const history = decisions([delivery({}, ['TargetSelected', 'PublicationConfirmed', 'DeliveryCancelled'])]);
    expect(history.map((entry) => entry.type)).toEqual(['DeliveryCancelled', 'TargetSelected']);
  });

  it('has a label for every event the orchestrator records', () => {
    const source = readFileSync('src/application/orchestrator.ts', 'utf8');
    const recorded = [...source.matchAll(/#(?:move|record)\((?:'\w+', )?'([A-Z]\w+)'/g)].map((match) => match[1]!);
    expect(recorded.length).toBeGreaterThan(15);
    expect(recorded.filter((type) => !(type in enUS.event))).toEqual([]);
  });
});

describe('decided requests stay locked until the state shows their effect', () => {
  const snapshot = (...deliveries: DeliveryDto[]): StateSnapshot => ({ simulated: true, deliveries });
  const request = { id: 'r1', kind: 'select-target', options: ['main'] } as DeliveryDto['pendingRequest'];

  it('keeps a decided request locked while a snapshot still shows it, then releases it', () => {
    const locks = [targetOf('SIM-00000001', { type: 'approve', requestId: 'r1' })];
    expect(isLocked(locks, { deliveryId: 'SIM-00000001', requestId: 'r1' })).toBe(true);
    expect(isLocked(locks, { deliveryId: 'SIM-00000001', requestId: 'r2' })).toBe(false);
    const stillOpen = pruneLocks(locks, snapshot(delivery({ pendingRequest: request })));
    expect(stillOpen).toEqual(locks);
    expect(pruneLocks(stillOpen, snapshot(delivery({ pendingRequest: undefined })))).toEqual([]);
  });

  it('locks a revision command until the delivery moves past that revision', () => {
    const locks = [targetOf('SIM-00000001', { type: 'resume', revision: 3 })];
    expect(pruneLocks(locks, snapshot(delivery({ revision: 3 })))).toEqual(locks);
    expect(pruneLocks(locks, snapshot(delivery({ revision: 4 })))).toEqual([]);
    expect(pruneLocks(locks, snapshot())).toEqual([]);
  });
});
