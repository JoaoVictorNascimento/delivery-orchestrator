/** Outbound ports (ADR-002). S1 implements them with fakes only. */
import type { Evidence, Finding } from '../domain/readiness.js';

export interface Snapshot {
  readonly contentId: string;
  readonly baseRevision: string;
  readonly branch: string;
}

export interface RepositoryPort {
  inspect(): Promise<Snapshot>;
  runChecks(): Promise<{ contentId: string; passed: boolean }>;
  /** Commits the working content and reports what was actually committed, and where. */
  commit(): Promise<{ revision: string; parent: string; contentId: string; branch: string }>;
  /** Normal push only. There is deliberately no force or merge operation. */
  push(request: { revision: string; sourceBranch: string }): Promise<void>;
}

export interface AgentPort {
  review(): Promise<readonly Finding[]>;
  fix(findings: readonly Finding[], feedback?: string): Promise<void>;
}

export interface MergeRequest {
  readonly iid: number;
  readonly url: string;
  readonly sourceBranch: string;
  readonly target: string;
  readonly headRevision: string;
}

export interface GitLabPort {
  listBranches(): Promise<readonly string[]>;
  createOrGetMergeRequest(request: { sourceBranch: string; target: string }): Promise<MergeRequest>;
  getEvidence(mergeRequest: MergeRequest): Promise<Evidence>;
}

export interface Ports {
  readonly repository: RepositoryPort;
  readonly agent: AgentPort;
  readonly gitlab: GitLabPort;
  readonly now: () => number;
}
