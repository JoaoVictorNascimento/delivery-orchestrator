/**
 * The coordinator behind the control center. It runs in the process that owns
 * the data directory (ADR-004), so it is the only writer of delivery state.
 */
import { randomBytes } from 'node:crypto';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { createFakeWorld } from '../adapters/fake/fakes.js';
import { persistWorld, savedScenario } from '../adapters/fake/persisted-world.js';
import { SCENARIO_IDS, SCENARIOS, type ScenarioId } from '../adapters/fake/scenarios.js';
import { Delivery, listDeliveries } from '../application/orchestrator.js';
import type { DeliveryStore, Ports } from '../application/ports.js';
import { DeliveryError } from '../domain/delivery.js';
import type { Command, DeliveryDto, StateSnapshot } from './api.js';

const PROJECT_ID = 'synthetic-project';
/** Deliveries of the real composition (S6.5); they are started from the command line. */
export const REAL_ID = /^REAL-[0-9a-f]{8}$/;
export const newRealId = (): string => `REAL-${randomBytes(4).toString('hex')}`;

/** Real adapters, composed by src/composition/real.ts. Without it the control center is synthetic. */
export interface RealBackend {
  readonly projectId: string;
  readonly ports: Omit<Ports, 'store' | 'now'>;
}
/** Only these ids ever name a file. */
const OWN_ID = /^SIM-[0-9a-f]{8}$/;

/** A read of external evidence that takes longer than this counts as failed. */
export const POLL_TIMEOUT_MS = 30_000;

export class UnknownDelivery extends Error {}

type World = ReturnType<typeof createFakeWorld>;

/** The version grows with every save, even one that changes nothing visible. */
const fingerprint = (snapshot: StateSnapshot) =>
  JSON.stringify(snapshot, (key, value: unknown) => (key === 'version' ? undefined : value));

export class ControlCenter {
  readonly #store: DeliveryStore;
  readonly #worldDirectory: string;
  readonly #worlds = new Map<string, { world: World; scenario: ScenarioId }>();
  readonly #queues = new Map<string, Promise<unknown>>();
  /** Deliveries with a command from a person running. */
  readonly #busy = new Set<string>();
  /** Deliveries with any work running, polls included. */
  readonly #running = new Set<string>();
  readonly #unreadable = new Set<string>();
  /** Deliveries whose read timed out and has not settled yet; they are not polled again. */
  readonly #hung = new Set<string>();
  readonly #pollTimeoutMs: number;
  readonly #listeners = new Set<(snapshot: StateSnapshot, visible: string) => void>();
  #notifying = false;
  #polling: Promise<void> | undefined;

  readonly #real: RealBackend | undefined;

  constructor(directory: string, store: DeliveryStore, pollTimeoutMs = POLL_TIMEOUT_MS, real?: RealBackend) {
    this.#pollTimeoutMs = pollTimeoutMs;
    this.#real = real;
    this.#worldDirectory = join(directory, 'worlds');
    if (!real) mkdirSync(this.#worldDirectory, { recursive: true, mode: 0o700 });
    // Every save is announced, so that views follow a command while it runs.
    this.#store = {
      load: (id) => store.load(id),
      list: () => store.list(),
      save: (id, expectedVersion, record) => {
        const version = store.save(id, expectedVersion, record);
        this.#notify();
        return version;
      },
    };
  }

  /** Unreadable records are skipped and reported once, so one cannot take the center down. */
  #list() {
    return listDeliveries(this.#store, (id, error) => {
      if (this.#unreadable.has(id)) return;
      this.#unreadable.add(id);
      console.error(`delivery ${id} is unreadable and is not shown:`, error instanceof Error ? error.message : error);
    });
  }

  snapshot(): StateSnapshot {
    const deliveries = this.#list().map((view): DeliveryDto => {
      const synthetic = this.#real ? undefined : this.#open(view.id);
      const busy = this.#busy.has(view.id);
      return {
        ...view,
        // Work in progress is not interrupted work.
        interrupted: view.interrupted && !this.#running.has(view.id),
        revision: view.events.length,
        scenario: synthetic?.scenario ?? null,
        busy,
        commandable: this.#real ? REAL_ID.test(view.id) : synthetic !== undefined,
      };
    });
    return { simulated: this.#real === undefined, deliveries };
  }

  /**
   * Calls `listener` with the current state, then whenever what a person would
   * see differs from what this listener was last given.
   */
  subscribe(listener: (snapshot: StateSnapshot) => void): () => void {
    let last: string | undefined;
    const deliver = (snapshot: StateSnapshot, visible: string) => {
      if (visible === last) return;
      last = visible;
      listener(snapshot);
    };
    const snapshot = this.snapshot();
    deliver(snapshot, fingerprint(snapshot));
    this.#listeners.add(deliver);
    return () => this.#listeners.delete(deliver);
  }

  async start(scenario: ScenarioId): Promise<string> {
    if (this.#real) throw new DeliveryError('real deliveries are started from the command line (delivery-real start)');
    const id = `SIM-${randomBytes(4).toString('hex')}`;
    this.#worlds.set(id, { world: this.#build(id, scenario), scenario });
    await this.#exclusive(id, () => this.#delivery(id).start());
    return id;
  }

  command(id: string, command: Command): Promise<void> {
    if (!this.#store.load(id)) return Promise.reject(new UnknownDelivery(`unknown delivery: ${id}`));
    return this.#exclusive(id, () => {
      const delivery = this.#delivery(id);
      if ('revision' in command && command.revision !== delivery.view().events.length) {
        throw new DeliveryError('the delivery changed since it was shown');
      }
      switch (command.type) {
        case 'select-target':
          return delivery.selectTarget(command.requestId, command.branch);
        case 'approve':
          return delivery.approve(command.requestId);
        case 'reject':
          return delivery.reject(command.requestId, command.feedback);
        case 'allow-more-corrections':
          return delivery.allowMoreCorrections(command.requestId);
        case 'resume':
          return delivery.resume();
        case 'reconcile':
          return delivery.reconcile();
        case 'cancel':
          return delivery.cancel();
        case 'complete':
          return delivery.complete().then(() => {
            // Completion re-reads the evidence and may decline; say so instead of reporting success.
            const { state } = delivery.view();
            if (state !== 'Completed') {
              throw new DeliveryError(`not completed: the evidence changed and the delivery is now ${state}`);
            }
          });
      }
    });
  }

  /**
   * Reads external evidence once for every published delivery. Interrupted work
   * is never continued here: reconciliation is a human command (ADR-009).
   */
  poll(): Promise<void> {
    this.#polling ??= this.#pollOnce().finally(() => (this.#polling = undefined));
    return this.#polling;
  }

  async #pollOnce(): Promise<void> {
    const watched = (state: string) => state === 'Monitoring' || state === 'MergeReady';
    for (const { id, state } of this.#list()) {
      const synthetic = this.#real ? undefined : this.#open(id);
      if (this.#real ? !REAL_ID.test(id) : !synthetic) continue;
      if (!watched(state) || this.#hung.has(id)) continue;
      await this.#exclusive(
        id,
        async () => {
          const delivery = this.#delivery(id);
          if (!watched(delivery.view().state)) return;
          if (synthetic) synthetic.world.clock.time += SCENARIOS[synthetic.scenario].elapsePerPoll ?? 0;
          await this.#withinTimeout(id, delivery.observe());
        },
        false,
      ).catch((error: unknown) => console.error(`poll of ${id} failed:`, error instanceof Error ? error.message : error));
    }
  }

  /**
   * A port that never answers must not stop the polling of other deliveries or
   * the shutdown. The read itself cannot be cancelled, so it is left running
   * and its delivery is not polled again until it settles.
   */
  async #withinTimeout(id: string, work: Promise<void>): Promise<void> {
    let timer: NodeJS.Timeout | undefined;
    const timeout = new Promise<never>((_, reject) => {
      timer = setTimeout(() => {
        this.#hung.add(id);
        void work.then(
          () => this.#hung.delete(id),
          () => this.#hung.delete(id),
        );
        reject(new Error(`no answer within ${this.#pollTimeoutMs} ms`));
      }, this.#pollTimeoutMs);
    });
    try {
      await Promise.race([work, timeout]);
    } finally {
      clearTimeout(timer);
    }
  }

  /** Waits for running commands, so that the store can be closed. */
  async idle(): Promise<void> {
    await this.#polling;
    await Promise.all(this.#queues.values());
  }

  /** One command at a time per delivery, so a check and its command are atomic. */
  #exclusive(id: string, task: () => Promise<void>, showBusy = true): Promise<void> {
    const next = (this.#queues.get(id) ?? Promise.resolve()).then(async () => {
      if (showBusy) this.#busy.add(id);
      this.#running.add(id);
      try {
        await task();
      } finally {
        this.#busy.delete(id);
        this.#running.delete(id);
        this.#notify();
      }
    });
    this.#queues.set(
      id,
      next.catch(() => undefined),
    );
    return next;
  }

  #delivery(id: string): Delivery {
    if (this.#real) {
      if (!REAL_ID.test(id)) throw new DeliveryError(`delivery ${id} was not created by the real composition`);
      return new Delivery(id, this.#real.projectId, { ...this.#real.ports, store: this.#store, now: Date.now });
    }
    const synthetic = this.#open(id);
    if (!synthetic) throw new DeliveryError(`delivery ${id} has no synthetic world here`);
    const { clock, ports } = synthetic.world;
    return new Delivery(id, PROJECT_ID, { ...ports, now: () => Date.now() + clock.time });
  }

  #open(id: string): { world: World; scenario: ScenarioId } | undefined {
    const cached = this.#worlds.get(id);
    if (cached || !OWN_ID.test(id) || this.#unreadable.has(id)) return cached;
    try {
      const scenario = savedScenario(this.#worldFile(id));
      if (!SCENARIO_IDS.includes(scenario as ScenarioId)) return undefined;
      const opened = { world: this.#build(id, scenario as ScenarioId), scenario: scenario as ScenarioId };
      this.#worlds.set(id, opened);
      return opened;
    } catch (error) {
      // One damaged file makes one delivery read-only, not the whole control center.
      this.#unreadable.add(id);
      console.error(`synthetic world of ${id} is unreadable:`, error instanceof Error ? error.message : error);
      return undefined;
    }
  }

  #build(id: string, scenario: ScenarioId): World {
    const world = createFakeWorld(this.#store);
    const { scripts, prepare } = SCENARIOS[scenario];
    prepare?.(world);
    persistWorld(world, this.#worldFile(id), scenario, scripts);
    return world;
  }

  #worldFile(id: string): string {
    return join(this.#worldDirectory, `${id}.json`);
  }

  /** Coalesces saves made in the same turn and drops those that change nothing visible. */
  #notify(): void {
    if (this.#notifying) return;
    this.#notifying = true;
    setImmediate(() => {
      this.#notifying = false;
      if (this.#listeners.size === 0) return;
      try {
        const snapshot = this.snapshot();
        const visible = fingerprint(snapshot);
        for (const listener of this.#listeners) listener(snapshot, visible);
      } catch (error) {
        console.error('could not publish state:', error instanceof Error ? error.message : error);
      }
    });
  }
}
