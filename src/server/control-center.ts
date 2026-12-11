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
import type { DeliveryStore } from '../application/ports.js';
import { DeliveryError } from '../domain/delivery.js';
import type { Command, DeliveryDto, StateSnapshot } from './api.js';

const PROJECT_ID = 'synthetic-project';
/** Only these ids ever name a file. */
const OWN_ID = /^SIM-[0-9a-f]{8}$/;

export class UnknownDelivery extends Error {}

type World = ReturnType<typeof createFakeWorld>;

export class ControlCenter {
  readonly #store: DeliveryStore;
  readonly #worldDirectory: string;
  readonly #worlds = new Map<string, { world: World; scenario: ScenarioId }>();
  readonly #queues = new Map<string, Promise<unknown>>();
  readonly #busy = new Set<string>();
  readonly #listeners = new Set<(snapshot: StateSnapshot) => void>();
  #published = '';
  #notifying = false;
  #polling: Promise<void> | undefined;

  constructor(directory: string, store: DeliveryStore) {
    this.#worldDirectory = join(directory, 'worlds');
    mkdirSync(this.#worldDirectory, { recursive: true, mode: 0o700 });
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

  snapshot(): StateSnapshot {
    const deliveries = listDeliveries(this.#store).map((view): DeliveryDto => {
      const synthetic = this.#open(view.id);
      const busy = this.#busy.has(view.id);
      return {
        ...view,
        interrupted: view.interrupted && !busy,
        revision: view.events.length,
        scenario: synthetic?.scenario ?? null,
        busy,
        commandable: synthetic !== undefined,
      };
    });
    return { simulated: true, deliveries };
  }

  /** Calls `listener` whenever what a person would see changes. */
  subscribe(listener: (snapshot: StateSnapshot) => void): () => void {
    this.#listeners.add(listener);
    return () => this.#listeners.delete(listener);
  }

  async start(scenario: ScenarioId): Promise<string> {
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
          return delivery.complete();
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
    for (const { id, state } of listDeliveries(this.#store)) {
      const synthetic = this.#open(id);
      if (!synthetic || !watched(state)) continue;
      await this.#exclusive(
        id,
        async () => {
          const delivery = this.#delivery(id);
          if (!watched(delivery.view().state)) return;
          synthetic.world.clock.time += SCENARIOS[synthetic.scenario].elapsePerPoll ?? 0;
          await delivery.observe();
        },
        false,
      ).catch((error: unknown) => console.error(`poll of ${id} failed:`, error instanceof Error ? error.message : error));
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
      try {
        await task();
      } finally {
        this.#busy.delete(id);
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
    const synthetic = this.#open(id);
    if (!synthetic) throw new DeliveryError(`delivery ${id} has no synthetic world here`);
    const { clock, ports } = synthetic.world;
    return new Delivery(id, PROJECT_ID, { ...ports, now: () => Date.now() + clock.time });
  }

  #open(id: string): { world: World; scenario: ScenarioId } | undefined {
    const cached = this.#worlds.get(id);
    if (cached || !OWN_ID.test(id)) return cached;
    const scenario = savedScenario(this.#worldFile(id));
    if (!SCENARIO_IDS.includes(scenario as ScenarioId)) return undefined;
    const opened = { world: this.#build(id, scenario as ScenarioId), scenario: scenario as ScenarioId };
    this.#worlds.set(id, opened);
    return opened;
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
        const visible = JSON.stringify(snapshot, (key, value: unknown) => (key === 'version' ? undefined : value));
        if (visible === this.#published) return;
        this.#published = visible;
        for (const listener of this.#listeners) listener(snapshot);
      } catch (error) {
        console.error('could not publish state:', error instanceof Error ? error.message : error);
      }
    });
  }
}
