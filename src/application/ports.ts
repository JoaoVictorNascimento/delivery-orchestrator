/** Outbound ports (ADR-002). Git has a real local adapter; GitLab and agents are still fakes. */
import type { Evidence, Finding } from '../domain/readiness.js';

export interface Snapshot {
  readonly contentId: string;
  readonly baseRevision: string;
  readonly branch: string;
  /** Whether the working copy differs from HEAD. */
  readonly uncommitted: boolean;
}

export interface Commit {
  readonly revision: string;
  readonly parent: string;
  readonly contentId: string;
  readonly branch: string;
}

export interface RepositoryPort {
  /** Identity of the one repository this port acts on (INV-01). */
  readonly id: string;
  inspect(): Promise<Snapshot>;
  runChecks(): Promise<{ contentId: string; passed: boolean }>;
  /**
   * Commits only if the working content, HEAD and branch are still the authorized
   * ones; otherwise returns undefined and changes nothing. Reports what was
   * actually committed, which the caller verifies again.
   */
  commit(authorized: Snapshot): Promise<Commit | undefined>;
  /** The commit at HEAD, used to tell whether an interrupted commit happened. */
  head(): Promise<Commit | undefined>;
  remoteHead(branch: string): Promise<string | undefined>;
  /** Whether the remote branch is at `revision` or already builds on it. */
  remoteContains(branch: string, revision: string): Promise<boolean>;
  /** Normal push only: a non-fast-forward is refused. There is deliberately no force or merge operation. */
  push(request: { revision: string; sourceBranch: string; target: string }): Promise<void>;
}

export interface AgentPort {
  review(): Promise<readonly Finding[]>;
  fix(findings: readonly Finding[], feedback?: string): Promise<void>;
  /**
   * Rejects while an earlier agent run has left something that must not be acted
   * on. Asked before every step, so that a delivery stays blocked.
   */
  verifyIntegrity?(): Promise<void>;
}

export interface MergeRequest {
  readonly iid: number;
  readonly url: string;
  readonly sourceBranch: string;
  readonly target: string;
  readonly headRevision: string;
}

/** Adapters must report `headRevision` only once GitLab has processed the last push. */
export interface GitLabPort {
  listBranches(): Promise<readonly string[]>;
  /** The open merge request for this pair, if any. Always asked before creating one. */
  findMergeRequest(request: { sourceBranch: string; target: string }): Promise<MergeRequest | undefined>;
  createMergeRequest(request: { sourceBranch: string; target: string }): Promise<MergeRequest>;
  getEvidence(mergeRequest: MergeRequest): Promise<Evidence>;
}

/** Durable delivery records. `save` rejects a stale `expectedVersion` (0 means new). */
export interface DeliveryStore {
  load(id: string): { version: number; record: unknown } | undefined;
  save(id: string, expectedVersion: number, record: unknown): number;
  /** Every stored delivery, for read-only views. A higher version means it changed. */
  list(): readonly { id: string; version: number; record: unknown }[];
}

export interface Ports {
  readonly store: DeliveryStore;
  readonly repository: RepositoryPort;
  readonly agent: AgentPort;
  readonly gitlab: GitLabPort;
  readonly now: () => number;
}
