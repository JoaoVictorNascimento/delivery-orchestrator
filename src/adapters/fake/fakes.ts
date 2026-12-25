/** Synthetic adapters: no filesystem, network, credentials or AI calls. */
import { createHash } from 'node:crypto';
import type {
  AgentExecution,
  AgentFix,
  AgentPort,
  AgentReview,
  Commit,
  DeliveryStore,
  GitLabPort,
  MergeRequest,
  Ports,
  RepositoryPort,
  Snapshot,
} from '../../application/ports.js';
import type { Evidence, Finding } from '../../domain/readiness.js';

const hash = (value: string): string => createHash('sha256').update(value).digest('hex').slice(0, 12);

export class FakeRepository implements RepositoryPort {
  readonly id: string = 'synthetic-repository';
  content = 'developer change';
  revision = hash('base');
  branch = 'feature/synthetic';
  checksPass = true;
  readonly pushed: string[] = [];
  readonly commits: Record<string, Commit> = {};
  readonly remote: Record<string, string> = {};

  async inspect() {
    const contentId = hash(this.content);
    const committed = this.commits[this.revision]?.contentId ?? hash('');
    return { contentId, baseRevision: this.revision, branch: this.branch, uncommitted: contentId !== committed };
  }

  async runChecks() {
    return { contentId: hash(this.content), passed: this.checksPass };
  }

  async commit(authorized?: Snapshot): Promise<Commit | undefined> {
    const current = await this.inspect();
    if (!current.uncommitted) throw new Error('nothing to commit');
    const { contentId } = current;
    if (
      authorized &&
      (authorized.contentId !== contentId ||
        authorized.baseRevision !== current.baseRevision ||
        authorized.branch !== current.branch)
    ) {
      return undefined;
    }
    const parent = this.revision;
    const revision = hash(`${parent}:${contentId}`);
    const commit = { revision, parent, contentId, branch: this.branch };
    this.commits[revision] = commit;
    this.revision = revision;
    return commit;
  }

  async head() {
    return this.commits[this.revision];
  }

  async remoteHead(branch: string) {
    return this.remote[branch];
  }

  async remoteContains(branch: string, revision: string) {
    return this.#buildsOn(this.remote[branch], revision);
  }

  #buildsOn(head: string | undefined, revision: string): boolean {
    for (let at = head; at !== undefined; at = this.commits[at]?.parent) if (at === revision) return true;
    return false;
  }

  async push({ revision, sourceBranch }: { revision: string; sourceBranch: string }) {
    if (!this.commits[revision]) throw new Error('unknown revision');
    const head = this.remote[sourceBranch];
    if (head !== undefined && !this.#buildsOn(revision, head)) throw new Error('non-fast-forward');
    this.remote[sourceBranch] = revision;
    this.pushed.push(revision);
  }
}

export class FakeAgent implements AgentPort {
  initialFindings: readonly Finding[] = [];
  readonly fixes: { findings: readonly Finding[]; feedback: string | undefined }[] = [];

  constructor(private readonly repository: FakeRepository) {}

  async review(): Promise<AgentReview> {
    return { findings: this.initialFindings, execution: this.#execution() };
  }

  async fix(findings: readonly Finding[], feedback?: string): Promise<AgentFix> {
    this.fixes.push({ findings, feedback });
    this.repository.content += `\nfix ${this.fixes.length}`;
    return { execution: this.#execution() };
  }

  #execution(): AgentExecution {
    return { provider: 'fake', version: null, model: null, startedAt: 0, finishedAt: 0, durationMs: 0, outcome: 'completed', rawUsage: null, usage: null };
  }
}

/** Builds evidence for the revision currently published. */
export type EvidenceScript = (current: { revision: string; target: string }) => Evidence;

export const passing: EvidenceScript = ({ revision, target }) => ({
  revision,
  target,
  mergeable: 'yes',
  review: { status: 'passed', revision, findings: [] },
  pipeline: { revision, jobs: [{ name: 'unit', requiredness: 'required', status: 'success' }] },
  approvals: { revision, required: 0, given: 0 },
  discussions: [],
});

export const silentReviewer: EvidenceScript = (current) => ({
  ...passing(current),
  review: { status: 'pending', revision: current.revision, findings: [] },
});

export const reviewFinding: EvidenceScript = (current) => ({
  ...passing(current),
  review: {
    status: 'changes-requested',
    revision: current.revision,
    findings: [{ id: 'F-1', summary: 'missing guard for negative quantity' }],
  },
});

export class FakeGitLab implements GitLabPort {
  branches: readonly string[] = ['main', 'develop'];
  /** Consumed in order; the last entry repeats. */
  scripts: EvidenceScript[] = [passing];
  mergeRequestsCreated = 0;
  mergeRequest: Omit<MergeRequest, 'headRevision'> | undefined;

  constructor(private readonly repository: FakeRepository) {}

  async listBranches() {
    return this.branches;
  }

  async findMergeRequest({ sourceBranch, target }: { sourceBranch: string; target: string }) {
    const open = this.mergeRequest;
    if (open?.sourceBranch !== sourceBranch || open.target !== target) return undefined;
    return { ...open, headRevision: this.repository.remote[sourceBranch]! };
  }

  async createMergeRequest({ sourceBranch, target }: { sourceBranch: string; target: string }) {
    this.mergeRequestsCreated += 1;
    const iid = this.mergeRequestsCreated;
    const url = `https://gitlab.invalid/synthetic/-/merge_requests/${iid}`;
    this.mergeRequest = { iid, url, sourceBranch, target };
    return { ...this.mergeRequest, headRevision: this.repository.remote[sourceBranch]! };
  }

  async getEvidence() {
    const script = this.scripts.length > 1 ? this.scripts.shift()! : this.scripts[0]!;
    return script({ revision: this.repository.pushed.at(-1)!, target: this.mergeRequest!.target });
  }
}

/** Stores JSON text, so that tests exercise the same serialization as a real store. */
export class MemoryStore implements DeliveryStore {
  readonly #rows = new Map<string, { version: number; json: string }>();

  load(id: string) {
    const row = this.#rows.get(id);
    return row && { version: row.version, record: JSON.parse(row.json) as unknown };
  }

  list() {
    return [...this.#rows.keys()].sort().map((id) => ({ id, ...this.load(id)! }));
  }

  save(id: string, expectedVersion: number, record: unknown) {
    if ((this.#rows.get(id)?.version ?? 0) !== expectedVersion) throw new Error('stale delivery version');
    const version = expectedVersion + 1;
    this.#rows.set(id, { version, json: JSON.stringify(record) });
    return version;
  }
}

export function createFakeWorld(store: DeliveryStore = new MemoryStore()) {
  const clock = { time: 0 };
  const repository = new FakeRepository();
  const agent = new FakeAgent(repository);
  const gitlab = new FakeGitLab(repository);
  const ports: Ports = { store, repository, agent, gitlab, now: () => clock.time };
  return { clock, repository, agent, gitlab, ports };
}
