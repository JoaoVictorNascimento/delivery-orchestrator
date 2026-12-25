/** Merge readiness (INV-15, 19, 20, 37, 38, 39). Anything unknown blocks. */
export type FindingSeverity = 'critical' | 'high' | 'medium' | 'low' | 'info';
export type FindingSource = 'agent-review' | 'ci' | 'merge-request' | 'human';
export type FindingDisposition = 'open' | 'fixed' | 'dismissed' | 'deferred';

/**
 * Every field after `summary` is optional (S7.0): records and answers written
 * before it exist without them, and an absent field means unknown, not a default.
 */
export interface Finding {
  readonly id: string;
  readonly summary: string;
  readonly severity?: FindingSeverity;
  /** Path relative to the working copy. */
  readonly file?: string;
  /** 1-based line in `file`. */
  readonly line?: number;
  readonly source?: FindingSource;
  readonly disposition?: FindingDisposition;
}

export interface CiJob {
  readonly name: string;
  readonly requiredness: 'required' | 'optional' | 'unknown';
  readonly status: 'success' | 'failed' | 'running' | 'canceled' | 'skipped';
}

export interface Evidence {
  readonly revision: string;
  readonly target: string;
  readonly mergeable: 'yes' | 'no' | 'unknown';
  readonly review: {
    readonly status: 'passed' | 'changes-requested' | 'pending';
    readonly revision: string;
    readonly findings: readonly Finding[];
  };
  /** null: no pipeline could be read. */
  readonly pipeline: { readonly revision: string; readonly jobs: readonly CiJob[] } | null;
  /** null counts mean unknown. */
  readonly approvals: { readonly revision: string; readonly required: number | null; readonly given: number | null };
  /** null: the list is unavailable or incomplete. */
  readonly discussions: readonly { readonly id: string; readonly resolvable: boolean; readonly resolved: boolean }[] | null;
}

export interface Readiness {
  readonly result: 'ready' | 'not-ready' | 'indeterminate';
  readonly blockers: readonly string[];
  readonly warnings: readonly string[];
  /** Problems on the current revision that call for a correction cycle. */
  readonly actionable: readonly Finding[];
}

export function evaluateReadiness(
  evidence: Evidence,
  current: { revision: string; target: string },
): Readiness {
  if (evidence.revision !== current.revision || evidence.target !== current.target) {
    return {
      result: 'indeterminate',
      blockers: ['evidence does not apply to the current revision and target'],
      warnings: [],
      actionable: [],
    };
  }

  const failed: string[] = [];
  const unknown: string[] = [];
  const warnings: string[] = [];
  const actionable: Finding[] = [];

  if (evidence.mergeable === 'no') failed.push('GitLab reports the merge request is not mergeable');
  if (evidence.mergeable === 'unknown') unknown.push('mergeability is unknown');

  const { review } = evidence;
  if (review.revision !== current.revision) unknown.push('review applies to another revision');
  else if (review.status === 'pending') unknown.push('review has not completed');
  else if (review.status === 'changes-requested') {
    failed.push('review requested changes');
    actionable.push(...review.findings);
  }

  const { pipeline } = evidence;
  const jobs = pipeline?.revision === current.revision ? pipeline.jobs : [];
  if (jobs.length === 0) unknown.push('no pipeline evidence for the current revision');
  for (const job of jobs) {
    if (job.status === 'success') continue;
    if (job.requiredness === 'optional') warnings.push(`optional job ${job.name}: ${job.status}`);
    else if (job.requiredness === 'unknown') unknown.push(`requiredness of job ${job.name} is unknown`);
    else if (job.status === 'running') unknown.push(`required job ${job.name} is still running`);
    else {
      failed.push(`required job ${job.name}: ${job.status}`);
      if (job.status === 'failed') actionable.push({ id: `ci:${job.name}`, summary: `CI job ${job.name} failed` });
    }
  }

  const { revision, required, given } = evidence.approvals;
  if (revision !== current.revision) unknown.push('approvals apply to another revision');
  else if (required === null || given === null) unknown.push('approvals are unknown');
  else if (given < required) failed.push(`approvals ${given} of ${required}`);

  if (evidence.discussions === null) unknown.push('discussions are unavailable or incomplete');
  const open = (evidence.discussions ?? []).filter((d) => d.resolvable && !d.resolved).length;
  if (open > 0) failed.push(`${open} unresolved discussion(s)`);

  const blockers = [...failed, ...unknown];
  const result = failed.length > 0 ? 'not-ready' : unknown.length > 0 ? 'indeterminate' : 'ready';
  return { result, blockers, warnings, actionable };
}
