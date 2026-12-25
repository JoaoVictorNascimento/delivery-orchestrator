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

/** Usage as the provider reported it, reduced to common fields. A field the provider did not report is null, never 0. */
export interface NormalizedUsage {
  readonly inputTokens: number | null;
  readonly outputTokens: number | null;
  readonly cacheReadTokens: number | null;
  readonly cacheWriteTokens: number | null;
  readonly costUsd: number | null;
}

/** What one agent run was and cost (S7.0). Written by the adapter, never by the agent. */
export interface AgentExecution {
  readonly provider: string;
  /** null: the adapter did not learn the version. */
  readonly version: string | null;
  /** null: no model was named or reported. */
  readonly model: string | null;
  readonly startedAt: number;
  readonly finishedAt: number;
  readonly durationMs: number;
  readonly outcome: 'completed' | 'failed';
  /** The provider's own usage object, bounded; null when it reported none. */
  readonly rawUsage: unknown;
  /** null when the provider reported no usage at all. */
  readonly usage: NormalizedUsage | null;
}

/** The execution an adapter attached to the error of a failed run, if it got far enough to measure one. */
export function executionOf(error: unknown): AgentExecution | undefined {
  const execution = typeof error === 'object' && error !== null ? (error as { execution?: unknown }).execution : undefined;
  return typeof execution === 'object' && execution !== null && typeof (execution as AgentExecution).provider === 'string' ? (execution as AgentExecution) : undefined;
}

export interface AgentReview {
  readonly findings: readonly Finding[];
  readonly execution: AgentExecution;
}

export interface AgentFix {
  readonly execution: AgentExecution;
}

export interface AgentPort {
  review(): Promise<AgentReview>;
  fix(findings: readonly Finding[], feedback?: string): Promise<AgentFix>;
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
