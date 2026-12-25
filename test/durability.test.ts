import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { createFakeWorld, MemoryStore, passing, reviewFinding } from '../src/adapters/fake/fakes.js';
import { SqliteStore } from '../src/adapters/sqlite/store.js';
import { Delivery, listDeliveries } from '../src/application/orchestrator.js';
import type { DeliveryStore } from '../src/application/ports.js';
import { DeliveryError } from '../src/domain/delivery.js';

const requestId = (delivery: Delivery) => delivery.view().pendingRequest!.id;

/** A store that can "die": nothing written afterwards is kept, as after a kill. */
class MortalStore implements DeliveryStore {
  dead = false;
  constructor(readonly inner: DeliveryStore = new MemoryStore()) {}
  load(id: string) {
    return this.inner.load(id);
  }
  list() {
    return this.inner.list();
  }
  save(id: string, version: number, record: unknown) {
    if (this.dead) throw new Error('process is gone');
    return this.inner.save(id, version, record);
  }
}

function setup(store = new MortalStore()) {
  const world = createFakeWorld(store);
  const open = () => new Delivery('D-1', 'P-1', world.ports);
  /** The process dies right after the named effect happens. */
  const killAfter = <T extends object>(owner: T, method: keyof T) => {
    const call = (owner[method] as (...args: unknown[]) => Promise<unknown>).bind(owner);
    owner[method] = (async (...args: unknown[]) => {
      await call(...args);
      owner[method] = call as T[keyof T];
      store.dead = true;
      throw new Error('killed');
    }) as T[keyof T];
  };
  const restart = () => {
    store.dead = false;
    return open();
  };
  return { ...world, store, open, killAfter, restart };
}

async function toTargetChoice(world: ReturnType<typeof setup>) {
  const delivery = world.open();
  await delivery.start();
  return delivery;
}

async function awaitingCorrectionApproval(world: ReturnType<typeof setup>) {
  const delivery = await toTargetChoice(world);
  await delivery.selectTarget(requestId(delivery), 'main');
  world.gitlab.scripts = [reviewFinding, passing];
  await delivery.observe();
  return delivery;
}

const effects = ({ repository, gitlab, agent }: ReturnType<typeof setup>) => ({
  commits: Object.keys(repository.commits).length,
  pushes: repository.pushed.length,
  mergeRequests: gitlab.mergeRequestsCreated,
  fixes: agent.fixes.length,
});

describe('AC-08: restart', () => {
  it('keeps a pending decision, which can be applied only once', async () => {
    const world = setup();
    const id = requestId(await awaitingCorrectionApproval(world));
    const reopened = world.restart();
    expect(reopened.view().state).toBe('AwaitingHuman');
    await reopened.approve(id);
    await expect(world.restart().approve(id)).rejects.toThrow(DeliveryError);
    expect(effects(world).pushes).toBe(2);
  });

  it('has no effects when a delivery is only opened', async () => {
    const world = setup();
    const delivery = await toTargetChoice(world);
    world.killAfter(world.repository, 'commit');
    await expect(delivery.selectTarget(requestId(delivery), 'main')).rejects.toThrow('killed');
    const reopened = world.restart();
    expect(reopened.view()).toMatchObject({ state: 'Active', interrupted: true });
    expect(effects(world)).toMatchObject({ commits: 1, pushes: 0, mergeRequests: 0 });
  });

  it.each([
    ['commit', 'repository'],
    ['push', 'repository'],
    ['createMergeRequest', 'gitlab'],
  ] as const)('repeats nothing after a kill following %s', async (method, owner) => {
    const world = setup();
    const delivery = await toTargetChoice(world);
    world.killAfter(world[owner] as unknown as Record<string, unknown>, method);
    await expect(delivery.selectTarget(requestId(delivery), 'main')).rejects.toThrow('killed');

    const reopened = world.restart();
    await reopened.reconcile();
    expect(reopened.view().state).toBe('Monitoring');
    expect(effects(world)).toMatchObject({ commits: 1, pushes: 1, mergeRequests: 1 });
  });

  it('does not run the agent again over a correction it already made', async () => {
    const world = setup();
    const delivery = await toTargetChoice(world);
    await delivery.selectTarget(requestId(delivery), 'main');
    world.gitlab.scripts = [reviewFinding, passing];
    world.killAfter(world.agent, 'fix');
    await expect(delivery.observe()).rejects.toThrow('killed');

    const reopened = world.restart();
    await reopened.reconcile();
    expect(reopened.view()).toMatchObject({ cycle: 1, state: 'AwaitingHuman' });
    expect(reopened.view().pendingRequest?.kind).toBe('validate-correction');
    expect(effects(world)).toMatchObject({ fixes: 1, pushes: 1 });
  });

  it('runs the agent when the interrupted correction left no change', async () => {
    const world = setup();
    const delivery = await toTargetChoice(world);
    await delivery.selectTarget(requestId(delivery), 'main');
    world.gitlab.scripts = [reviewFinding, passing];
    const fix = world.agent.fix.bind(world.agent);
    world.agent.fix = async () => {
      world.store.dead = true;
      throw new Error('killed');
    };
    await expect(delivery.observe()).rejects.toThrow('killed');
    world.agent.fix = fix;

    await world.restart().reconcile();
    expect(effects(world).fixes).toBe(1);
  });

  it('asks again if the content changed between the kill and the restart', async () => {
    const world = setup();
    const delivery = await awaitingCorrectionApproval(world);
    const commit = world.repository.commit.bind(world.repository);
    world.repository.commit = async () => {
      world.store.dead = true;
      throw new Error('killed before committing');
    };
    await expect(delivery.approve(requestId(delivery))).rejects.toThrow('killed');
    world.repository.commit = commit;
    world.repository.content += '\nedit while stopped';

    const reopened = world.restart();
    await reopened.reconcile();
    expect(reopened.view().pendingRequest?.kind).toBe('validate-correction');
    expect(effects(world)).toMatchObject({ commits: 1, pushes: 1 });
  });
});

describe('reconciling a blocked delivery', () => {
  it('AC-07: adopts the merge request whose creation response was lost', async () => {
    const world = setup();
    const delivery = await toTargetChoice(world);
    const create = world.gitlab.createMergeRequest.bind(world.gitlab);
    world.gitlab.createMergeRequest = async (request) => {
      await create(request);
      throw new Error('response lost');
    };
    await expect(delivery.selectTarget(requestId(delivery), 'main')).rejects.toThrow('response lost');
    expect(delivery.view()).toMatchObject({ state: 'Blocked', interrupted: true });

    await delivery.reconcile();
    expect(delivery.view().state).toBe('Monitoring');
    expect(delivery.view().mergeRequest?.iid).toBe(1);
    expect(effects(world)).toMatchObject({ pushes: 1, mergeRequests: 1 });
  });

  it('retries a push that never reached the remote', async () => {
    const world = setup();
    const delivery = await toTargetChoice(world);
    const push = world.repository.push.bind(world.repository);
    world.repository.push = async () => {
      throw new Error('connection refused');
    };
    await expect(delivery.selectTarget(requestId(delivery), 'main')).rejects.toThrow('refused');
    world.repository.push = push;
    await delivery.reconcile();
    expect(effects(world)).toMatchObject({ commits: 1, pushes: 1, mergeRequests: 1 });
  });

  it('does not push over a remote branch that someone else moved', async () => {
    const world = setup();
    const delivery = await awaitingCorrectionApproval(world);
    world.repository.remote['feature/synthetic'] = 'someone-elses-commit';
    await delivery.approve(requestId(delivery));
    expect(delivery.view().state).toBe('Blocked');
    await delivery.reconcile();
    expect(delivery.view().state).toBe('Blocked');
    expect(effects(world).pushes).toBe(1);
  });

  it('does not open a second merge request when the first one is gone', async () => {
    const world = setup();
    const delivery = await awaitingCorrectionApproval(world);
    world.gitlab.mergeRequest = undefined; // merged or closed by someone
    await delivery.approve(requestId(delivery));
    expect(delivery.view().state).toBe('Blocked');
    expect(effects(world).mergeRequests).toBe(1);
  });

  it('continues once a failing check is fixed, still asking for approval', async () => {
    const world = setup();
    const delivery = await toTargetChoice(world);
    await delivery.selectTarget(requestId(delivery), 'main');
    world.gitlab.scripts = [reviewFinding, passing];
    world.repository.checksPass = false;
    await delivery.observe();
    expect(delivery.view().state).toBe('Blocked');

    await delivery.reconcile();
    expect(delivery.view().state).toBe('Blocked');
    world.repository.checksPass = true;
    await delivery.reconcile();
    expect(delivery.view().pendingRequest?.kind).toBe('validate-correction');
    expect(effects(world)).toMatchObject({ fixes: 1, pushes: 1 });
  });

  it('keeps an unexpected commit blocked until it is removed', async () => {
    const world = setup();
    const delivery = await awaitingCorrectionApproval(world);
    const published = world.repository.revision;
    const commit = world.repository.commit.bind(world.repository);
    world.repository.commit = async () => {
      world.repository.content += '\nrace';
      return commit(); // ignores the authorization, as a faulty adapter would
    };
    await delivery.approve(requestId(delivery));
    world.repository.commit = commit;
    await delivery.reconcile();
    expect(delivery.view().state).toBe('Blocked');

    world.repository.revision = published; // the developer resets the commit
    await delivery.reconcile();
    expect(delivery.view().pendingRequest?.kind).toBe('validate-correction');
    expect(effects(world).pushes).toBe(1);
  });

  it('has nothing to reconcile in a healthy or cancelled delivery', async () => {
    const world = setup();
    const delivery = await toTargetChoice(world);
    await expect(delivery.reconcile()).rejects.toThrow(DeliveryError);
    await delivery.cancel();
    await expect(delivery.reconcile()).rejects.toThrow(DeliveryError);
  });
});

describe('review findings', () => {
  it('never overlaps two objects opened for the same delivery', async () => {
    const world = setup();
    const first = await toTargetChoice(world);
    await first.selectTarget(requestId(first), 'main');
    world.gitlab.scripts = [reviewFinding, passing];
    const second = world.open();
    const results = await Promise.allSettled([first.observe(), second.reconcile()]);
    expect(results.map((r) => r.status)).toEqual(['fulfilled', 'rejected']);
    expect(effects(world).fixes).toBe(1);
  });

  it('does not push again when others built on top of a push whose result was lost', async () => {
    const world = setup();
    const delivery = await toTargetChoice(world);
    world.killAfter(world.repository, 'push');
    await expect(delivery.selectTarget(requestId(delivery), 'main')).rejects.toThrow('killed');
    const ours = world.repository.revision;
    world.repository.commits['theirs'] = { revision: 'theirs', parent: ours, contentId: 'x', branch: 'feature/synthetic' };
    world.repository.remote['feature/synthetic'] = 'theirs';

    const reopened = world.restart();
    await reopened.reconcile();
    expect(reopened.view().state).toBe('Blocked');
    expect(world.repository.remote['feature/synthetic']).toBe('theirs');
    expect(effects(world).pushes).toBe(1);
  });

  it('never overwrites a diverged remote branch on first publication', async () => {
    const world = setup();
    const delivery = await toTargetChoice(world);
    world.repository.remote['feature/synthetic'] = 'someone-elses-commit';
    await expect(delivery.selectTarget(requestId(delivery), 'main')).rejects.toThrow('non-fast-forward');
    expect(delivery.view().state).toBe('Blocked');
    expect(world.repository.remote['feature/synthetic']).toBe('someone-elses-commit');
  });

  it('pauses instead of asking approval when a correction changed nothing', async () => {
    const world = setup();
    const delivery = await toTargetChoice(world);
    await delivery.selectTarget(requestId(delivery), 'main');
    world.gitlab.scripts = [reviewFinding];
    world.agent.fix = async () => ({ execution: { provider: 'fake', version: null, model: null, startedAt: 0, finishedAt: 0, durationMs: 0, outcome: 'completed', rawUsage: null, usage: null } });
    await delivery.observe();
    expect(delivery.view()).toMatchObject({ state: 'Paused', interrupted: false });
    expect(effects(world)).toMatchObject({ commits: 1, pushes: 1 });
    await delivery.resume();
    expect(delivery.view().state).toBe('Monitoring');
  });

  it('publishes work the developer had already committed', async () => {
    const world = setup();
    await world.repository.commit();
    const delivery = await toTargetChoice(world);
    await delivery.selectTarget(requestId(delivery), 'main');
    expect(delivery.view().state).toBe('Monitoring');
    expect(effects(world)).toMatchObject({ commits: 1, pushes: 1, mergeRequests: 1 });
  });
});

describe('shared contracts for S3 and S4', () => {
  it('commits nothing when the working copy changes right before the commit', async () => {
    const world = setup();
    const delivery = await awaitingCorrectionApproval(world);
    const commit = world.repository.commit.bind(world.repository);
    world.repository.commit = async (authorized) => {
      world.repository.content += '\nrace';
      return commit(authorized);
    };
    await delivery.approve(requestId(delivery));
    expect(delivery.view().state).toBe('Blocked');
    expect(effects(world)).toMatchObject({ commits: 1, pushes: 1 });

    world.repository.commit = commit;
    await delivery.reconcile();
    expect(delivery.view().pendingRequest?.kind).toBe('validate-correction');
  });

  it('lists stored deliveries as the views their commands produce', async () => {
    const world = setup();
    const delivery = await toTargetChoice(world);
    expect(listDeliveries(world.store)).toEqual([delivery.view()]);
    expect(delivery.view().version).toBeGreaterThan(0);
  });
});

describe('AC-09: duplicate and out-of-order evidence', () => {
  it('corrects once however often the old evidence is delivered', async () => {
    const world = setup();
    const delivery = await awaitingCorrectionApproval(world);
    const old = await reviewFinding({ revision: world.repository.pushed[0]!, target: 'main' });
    await expect(delivery.observe()).rejects.toThrow(DeliveryError);
    await delivery.approve(requestId(delivery));
    world.gitlab.getEvidence = async () => old;
    await delivery.observe();
    await delivery.observe();
    expect(delivery.view()).toMatchObject({ state: 'Monitoring', cycle: 1 });
    expect(effects(world).fixes).toBe(1);
  });
});

describe('SQLite store', () => {
  const directories: string[] = [];
  const directory = () => {
    const path = mkdtempSync(join(tmpdir(), 'delivery-test-'));
    directories.push(path);
    return path;
  };
  afterEach(() => directories.splice(0).forEach((path) => rmSync(path, { recursive: true, force: true })));

  it('recovers a delivery after the database is closed and reopened', async () => {
    const path = directory();
    const first = new SqliteStore(path);
    const world = setup(new MortalStore(first));
    const delivery = await toTargetChoice(world);
    first.close();

    const second = new SqliteStore(path);
    const reopened = new Delivery('D-1', 'P-1', { ...world.ports, store: second });
    expect(reopened.view()).toEqual(delivery.view());
    expect(listDeliveries(second)).toEqual([delivery.view()]);
    second.close();
  });

  it('admits one coordinator per data directory', () => {
    const path = directory();
    const first = new SqliteStore(path);
    expect(() => new SqliteStore(path)).toThrow('in use');
    first.close();
    new SqliteStore(path).close();
  });

  it('rejects a stale version and another project', async () => {
    const store = new SqliteStore(directory());
    expect(store.save('x', 0, {})).toBe(1);
    expect(() => store.save('x', 0, {})).toThrow('stale');
    expect(store.save('x', 1, {})).toBe(2);
    expect(() => store.save('x', 1, {})).toThrow('stale');

    const world = createFakeWorld(store);
    await new Delivery('D-1', 'P-1', world.ports).start();
    expect(() => new Delivery('D-1', 'P-2', world.ports)).toThrow(DeliveryError);
    store.close();
  });
});
