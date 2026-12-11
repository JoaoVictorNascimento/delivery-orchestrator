/** Synthetic adapters: no filesystem, network, credentials or AI calls. */
import { createHash } from 'node:crypto';
import type { AgentPort, GitLabPort, MergeRequest, Ports, RepositoryPort } from '../../application/ports.js';
import type { Evidence, Finding } from '../../domain/readiness.js';

const hash = (value: string): string => createHash('sha256').update(value).digest('hex').slice(0, 12);

export class FakeRepository implements RepositoryPort {
  content = 'developer change';
  head = hash('base');
  checksPass = true;
  readonly pushed: string[] = [];
  #commits = new Map<string, string>();

  async inspect() {
    return { contentId: hash(this.content), baseRevision: this.head };
  }

  async runChecks() {
    return { contentId: hash(this.content), passed: this.checksPass };
  }

  async commit() {
    const contentId = hash(this.content);
    const revision = hash(`${this.head}:${contentId}`);
    this.#commits.set(revision, contentId);
    this.head = revision;
    return { revision, contentId };
  }

  async push(revision: string) {
    if (!this.#commits.has(revision)) throw new Error('unknown revision');
    this.pushed.push(revision);
  }
}

export class FakeAgent implements AgentPort {
  initialFindings: readonly Finding[] = [];
  readonly fixes: { findings: readonly Finding[]; feedback: string | undefined }[] = [];

  constructor(private readonly repository: FakeRepository) {}

  async review() {
    return this.initialFindings;
  }

  async fix(findings: readonly Finding[], feedback?: string) {
    this.fixes.push({ findings, feedback });
    this.repository.content += `\nfix ${this.fixes.length}`;
  }
}

/** Builds evidence for the revision currently published. */
export type EvidenceScript = (current: { revision: string; target: string }) => Evidence;

export const passing: EvidenceScript = ({ revision, target }) => ({
  revision,
  target,
  mergeable: 'yes',
  review: { status: 'passed', revision, findings: [] },
  jobs: [{ name: 'unit', requiredness: 'required', status: 'success' }],
  approvals: { required: 0, given: 0 },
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
  #mergeRequest: MergeRequest | undefined;
  #target = '';

  constructor(private readonly repository: FakeRepository) {}

  async listBranches() {
    return this.branches;
  }

  async createOrGetMergeRequest(target: string) {
    this.#target = target;
    if (!this.#mergeRequest) {
      this.mergeRequestsCreated += 1;
      this.#mergeRequest = { iid: 1, url: 'https://gitlab.invalid/synthetic/-/merge_requests/1' };
    }
    return this.#mergeRequest;
  }

  async getEvidence() {
    const script = this.scripts.length > 1 ? this.scripts.shift()! : this.scripts[0]!;
    return script({ revision: this.repository.pushed.at(-1)!, target: this.#target });
  }
}

export function createFakeWorld() {
  const clock = { time: 0 };
  const repository = new FakeRepository();
  const agent = new FakeAgent(repository);
  const gitlab = new FakeGitLab(repository);
  const ports: Ports = { repository, agent, gitlab, now: () => clock.time };
  return { clock, repository, agent, gitlab, ports };
}
