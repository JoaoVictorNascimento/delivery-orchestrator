/**
 * S6.5: the whole workflow over the real composition. A real temporary Git
 * repository, a bare remote behind the in-process fake GitLab (real smart-HTTP
 * Git), the synthetic agent executable, a real SQLite store. Nothing leaves the machine.
 */
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { SqliteStore } from '../src/adapters/sqlite/store.js';
import type { Delivery } from '../src/application/orchestrator.js';
import type { DeliveryStore, RepositoryPort } from '../src/application/ports.js';
import { type Composition, openRealDelivery } from '../src/composition/real.js';
import { REAL_ID } from '../src/server/control-center.js';
import { Lab, TOKEN } from './real-helpers.js';

let lab: Lab;
beforeEach(async () => {
  lab = await Lab.create();
});
afterEach(() => lab.dispose());

/** Reopens a delivery the way a restarted process does: new store handle, new adapters. */
async function restart(store: SqliteStore, scenario: string, id: string, wrap?: (c: Composition) => Composition) {
  store.close();
  const reopened = new SqliteStore(lab.data);
  const composition = wrap ? wrap(await lab.compose(scenario)) : await lab.compose(scenario);
  return { store: reopened, delivery: openRealDelivery(composition, reopened, id) };
}

/** Does the real effect, then fails as if the process had died before it learned of it. */
const crashAfter = (effect: 'push' | 'createMergeRequest') => (composition: Composition): Composition => {
  const real = composition.ports.repository;
  const repository: RepositoryPort = {
    id: real.id,
    inspect: () => real.inspect(),
    runChecks: () => real.runChecks(),
    commit: (authorized) => real.commit(authorized),
    head: () => real.head(),
    remoteHead: (branch) => real.remoteHead(branch),
    remoteContains: (branch, revision) => real.remoteContains(branch, revision),
    push: async (request) => {
      await real.push(request);
      if (effect === 'push') throw new Error('simulated crash after the push');
    },
  };
  const gitlab = composition.ports.gitlab;
  return {
    ...composition,
    ports: {
      ...composition.ports,
      repository,
      gitlab: {
        listBranches: () => gitlab.listBranches(),
        findMergeRequest: (request) => gitlab.findMergeRequest(request),
        getEvidence: (mr) => gitlab.getEvidence(mr),
        createMergeRequest: async (request) => {
          const created = await gitlab.createMergeRequest(request);
          if (effect === 'createMergeRequest') throw new Error('simulated crash after the merge request');
          return created;
        },
      },
    },
  };
};

async function toApproval(delivery: Delivery) {
  await delivery.start();
  expect(delivery.view().pendingRequest?.kind).toBe('select-target');
  await delivery.selectTarget(delivery.view().pendingRequest!.id, 'main');
  expect(delivery.view().pendingRequest?.kind).toBe('validate-correction');
}

/**
 * Stands in for a process that is killed (SIGKILL): once `dies()` is called nothing more is
 * saved, so the stored record is whatever was saved before the effect, not a tidy Blocked one.
 */
class DyingStore implements DeliveryStore {
  #dead = false;
  constructor(readonly inner: SqliteStore) {}
  dies = () => void (this.#dead = true);
  load = (id: string) => this.inner.load(id);
  list = () => this.inner.list();
  save(id: string, expectedVersion: number, record: unknown): number {
    if (this.#dead) throw new Error('process is dead');
    return this.inner.save(id, expectedVersion, record);
  }
}

describe('a real delivery end to end', () => {
  it('reviews, fixes, asks, commits exactly the approved change, pushes it, opens the merge request and reaches merge-ready', async () => {
    const scenario = lab.agentScenario([{ do: 'dump-env', when: 'fix', to: `${lab.agentHome}/agent-env.json` }]);
    const composition = await lab.compose(scenario);
    expect(composition.contained).toBe(process.platform === 'darwin');
    const store = new SqliteStore(lab.data);
    const delivery = openRealDelivery(composition, store);
    expect(delivery.id).toMatch(REAL_ID);
    const base = lab.head();

    await toApproval(delivery);
    // Nothing is committed or published before a person approves the agent's change.
    expect(lab.head()).toBe(base);
    expect(lab.fake.branchHead('feature/lab')).toBeUndefined();
    expect(lab.read(`${lab.root}/a.txt`)).toBe('fixed\n');

    await delivery.approve(delivery.view().pendingRequest!.id);
    expect(delivery.view().state).toBe('Monitoring');
    expect(lab.git('show', 'HEAD:a.txt')).toBe('fixed');
    expect(lab.git('rev-parse', 'HEAD^')).toBe(base);
    expect(lab.fake.branchHead('feature/lab')).toBe(lab.head());
    expect(lab.fake.branchHead('main')).toBe(base); // the protected branch is untouched
    expect(lab.fake.mrs).toHaveLength(1);
    expect(delivery.view().mergeRequest).toMatchObject({ sourceBranch: 'feature/lab', target: 'main', headRevision: lab.head() });

    lab.fake.pipelines = [{ id: 11, sha: lab.head(), jobs: [{ name: 'test', status: 'success', allow_failure: false }] }];
    await delivery.observe();
    expect(delivery.view().state).toBe('MergeReady');
    await delivery.complete();
    expect(delivery.view().state).toBe('Completed');
    expect(lab.fake.mrs).toHaveLength(1); // nothing was merged

    // Secrets: the token is in no stored record, no log line of the workflow and not in the agent's environment or arguments.
    const stored = JSON.stringify(store.list());
    expect(stored).not.toContain(TOKEN);
    store.close();
    for (const file of lab.files().filter((f) => f !== lab.tokenFile)) expect(lab.read(file), file).not.toContain(TOKEN);
    const env = JSON.parse(lab.read(`${lab.agentHome}/agent-env.json`)) as { env: Record<string, string>; argv: string[] };
    expect(JSON.stringify(env)).not.toContain(TOKEN);
    expect(Object.keys(env.env).filter((name) => /TOKEN|GITLAB|GL_/.test(name))).toEqual([]);
  });

  it('crash after the push: reconciling in a new process publishes nothing twice and opens exactly one merge request', async () => {
    const scenario = lab.agentScenario();
    const store = new SqliteStore(lab.data);
    const crashing = crashAfter('push')(await lab.compose(scenario));
    const first = openRealDelivery(crashing, store);
    await toApproval(first);
    await expect(first.approve(first.view().pendingRequest!.id)).rejects.toThrow(/simulated crash/);
    expect(first.view().state).toBe('Blocked');
    const committed = lab.head();
    expect(lab.fake.branchHead('feature/lab')).toBe(committed); // the effect happened
    expect(lab.fake.mrs).toHaveLength(0);

    const { store: reopened, delivery } = await restart(store, scenario, first.id);
    expect(delivery.view().state).toBe('Blocked'); // the record survived the process
    await delivery.reconcile();
    expect(delivery.view().state).toBe('Monitoring');
    expect(lab.head()).toBe(committed); // no second commit
    expect(lab.fake.mrs).toHaveLength(1);
    expect(lab.git('rev-list', '--count', 'main..HEAD')).toBe('1');
    reopened.close();
  });

  it('crash after the merge request was created: reconciling finds it instead of creating another', async () => {
    const scenario = lab.agentScenario();
    const store = new SqliteStore(lab.data);
    const first = openRealDelivery(crashAfter('createMergeRequest')(await lab.compose(scenario)), store);
    await toApproval(first);
    await expect(first.approve(first.view().pendingRequest!.id)).rejects.toThrow(/simulated crash/);
    expect(lab.fake.mrs).toHaveLength(1);

    const { store: reopened, delivery } = await restart(store, scenario, first.id);
    await delivery.reconcile();
    expect(delivery.view().state).toBe('Monitoring');
    expect(lab.fake.mrs).toHaveLength(1);
    expect(delivery.view().mergeRequest?.iid).toBe(lab.fake.mrs[0]!.iid);
    reopened.close();
  });

  it('a lost GitLab response leaves the delivery blocked; reconciling recovers the merge request that was created', async () => {
    const scenario = lab.agentScenario();
    const store = new SqliteStore(lab.data);
    const delivery = openRealDelivery(await lab.compose(scenario), store);
    await toApproval(delivery);
    lab.fake.loseCreateResponse = true;
    await expect(delivery.approve(delivery.view().pendingRequest!.id)).rejects.toThrow();
    expect(delivery.view().state).toBe('Blocked');
    expect(lab.fake.mrs).toHaveLength(1);
    lab.fake.loseCreateResponse = false;
    await delivery.reconcile();
    expect(delivery.view().state).toBe('Monitoring');
    expect(lab.fake.mrs).toHaveLength(1);
    store.close();
  });

  it('a wrong token blocks the delivery and appears in no error, event or file', async () => {
    const wrong = 'glpat-WRONGWRONG0000';
    const { writeFileSync } = await import('node:fs');
    writeFileSync(lab.tokenFile, `${wrong}\n`, { mode: 0o600 });
    const store = new SqliteStore(lab.data);
    const delivery = openRealDelivery(await lab.compose(lab.agentScenario()), store);
    await delivery.start().catch((error: unknown) => {
      expect(String(error)).not.toContain(wrong);
    });
    expect(delivery.view().state).toBe('Blocked');
    expect(delivery.view().pendingRequest).toBeUndefined();
    expect(JSON.stringify(delivery.view())).not.toContain(wrong);
    expect(JSON.stringify(store.list())).not.toContain(wrong);
    store.close();
    for (const file of lab.files().filter((f) => f !== lab.tokenFile)) expect(lab.read(file), file).not.toContain(wrong);
    expect(lab.fake.branchHead('feature/lab')).toBeUndefined();
  });

  for (const effect of ['push', 'createMergeRequest'] as const) {
    it(`killed right after the ${effect === 'push' ? 'push' : 'merge request was created'}, with the record still Active: reconciling yields one commit, one remote branch, one merge request`, async () => {
      const scenario = lab.agentScenario();
      const sqlite = new SqliteStore(lab.data);
      const dying = new DyingStore(sqlite);
      const real = await lab.compose(scenario);
      const doomed: Composition = {
        ...real,
        ports: {
          ...real.ports,
          repository: {
            ...bind(real.ports.repository),
            push: async (request) => {
              await real.ports.repository.push(request);
              if (effect === 'push') {
                dying.dies();
                throw new Error('killed');
              }
            },
          },
          gitlab: {
            ...bindGitLab(real.ports.gitlab),
            createMergeRequest: async (request) => {
              const created = await real.ports.gitlab.createMergeRequest(request);
              dying.dies();
              throw new Error('killed');
              return created;
            },
          },
        },
      };
      const first = openRealDelivery(doomed, dying);
      await toApproval(first);
      await expect(first.approve(first.view().pendingRequest!.id)).rejects.toThrow();
      const committed = lab.head();
      expect(lab.fake.branchHead('feature/lab')).toBe(committed); // the remote effect happened
      expect(lab.fake.mrs).toHaveLength(effect === 'push' ? 0 : 1);

      // The record on disk was never told: it is still Active, mid-step, not Blocked.
      sqlite.close();
      const reopened = new SqliteStore(lab.data);
      const delivery = openRealDelivery(await lab.compose(scenario), reopened, first.id);
      expect(delivery.view().state).toBe('Active');
      expect(delivery.view().interrupted).toBe(true);
      await delivery.reconcile();
      expect(delivery.view().state).toBe('Monitoring');
      expect(lab.head()).toBe(committed);
      expect(lab.git('rev-list', '--count', 'main..HEAD')).toBe('1');
      expect(lab.fake.branches().filter((b) => b === 'feature/lab')).toHaveLength(1);
      expect(lab.fake.mrs).toHaveLength(1);
      expect(delivery.view().mergeRequest?.iid).toBe(lab.fake.mrs[0]!.iid);
      reopened.close();
    });
  }
});

const bind = (real: RepositoryPort): RepositoryPort => ({
  id: real.id,
  inspect: () => real.inspect(),
  runChecks: () => real.runChecks(),
  commit: (authorized) => real.commit(authorized),
  head: () => real.head(),
  remoteHead: (branch) => real.remoteHead(branch),
  remoteContains: (branch, revision) => real.remoteContains(branch, revision),
  push: (request) => real.push(request),
});
const bindGitLab = (real: Composition['ports']['gitlab']): Composition['ports']['gitlab'] => ({
  listBranches: () => real.listBranches(),
  findMergeRequest: (request) => real.findMergeRequest(request),
  createMergeRequest: (request) => real.createMergeRequest(request),
  getEvidence: (mr) => real.getEvidence(mr),
});
