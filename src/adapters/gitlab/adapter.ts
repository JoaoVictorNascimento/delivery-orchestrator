/**
 * GitLabPort over the GitLab REST API. Rules that keep "unknown" unknown:
 * - a merge request revision is reported only after GitLab processed the push;
 * - a list that may be incomplete becomes null (evidence) or an error, never [];
 * - text written by other people is data: it is cleaned and truncated, never interpreted.
 */
import type { GitLabPort, MergeRequest } from '../../application/ports.js';
import type { CiJob, Evidence, Finding } from '../../domain/readiness.js';
import { GitLabClient, GitLabError, Incomplete } from './client.js';
import { type Pinned } from './config.js';
import { clean } from './text.js';

/** GitLab has not (yet) processed the pushed revision. Nothing is wrong; ask again later. */
export class GitLabPending extends GitLabError {}

export interface AdapterOptions {
  readonly approvalsResetOnPush?: boolean;
  /** Waiting for GitLab to process a push. */
  readonly processing?: { readonly attempts: number; readonly delayMs: number };
  readonly sleep?: (ms: number) => Promise<void>;
}

const HEX = /^(?:[0-9a-f]{40}|[0-9a-f]{64})$/;

type Json = Record<string, unknown>;
const isObject = (value: unknown): value is Json => typeof value === 'object' && value !== null && !Array.isArray(value);
const str = (value: unknown): string | undefined => (typeof value === 'string' ? value : undefined);
const int = (value: unknown): number | undefined => (typeof value === 'number' && Number.isSafeInteger(value) ? value : undefined);

interface Parsed {
  readonly mergeRequest: Omit<MergeRequest, 'headRevision'>;
  readonly sha: string;
  readonly diffHead: string | undefined;
  readonly state: string;
  readonly detailed: string | undefined;
}

export class GitLabAdapter implements GitLabPort {
  readonly #client: GitLabClient;
  readonly #pin: Pinned;
  readonly #options: AdapterOptions;

  constructor(client: GitLabClient, pin: Pinned, options: AdapterOptions = {}) {
    this.#client = client;
    this.#pin = pin;
    this.#options = options;
  }

  async listBranches(): Promise<readonly string[]> {
    const items = await this.#client.list('/repository/branches');
    const names = items.map((item) => (isObject(item) ? str(item['name']) : undefined));
    if (names.some((name) => name === undefined || name === '')) throw new Incomplete('a branch entry has no name');
    // Names become target options that people read. One with invisible or bidi characters
    // is not offered: showing it cleaned would let someone pick a branch they did not see.
    const shown = (names as string[]).filter((name) => clean(name, 255) === name);
    if (shown.length === 0) throw new Incomplete('no branch with a displayable name');
    return shown;
  }

  async findMergeRequest(request: { sourceBranch: string; target: string }): Promise<MergeRequest | undefined> {
    const found = await this.#find(request);
    return found && (await this.#settled(found));
  }

  async createMergeRequest(request: { sourceBranch: string; target: string }): Promise<MergeRequest> {
    // Asked again here: a retry after a lost response must find the first one.
    if (request.sourceBranch === request.target) throw new GitLabError('the source branch is the target branch');
    const existing = await this.#find(request);
    if (existing) return this.#settled(existing);
    let reply;
    try {
      reply = await this.#client.request('POST', '/merge_requests', {}, {
        source_branch: request.sourceBranch,
        target_branch: request.target,
        title: clean(`Delivery: ${request.sourceBranch}`, 120),
        remove_source_branch: false,
        squash: false,
      });
    } catch (error) {
      // 409: another open merge request exists for the pair. Adopt it, never add a second.
      if (error instanceof GitLabError && error.status === 409) {
        const raced = await this.#find(request);
        if (raced) return this.#settled(raced);
      }
      throw error;
    }
    const parsed = this.#parse(reply.body);
    if (parsed.mergeRequest.sourceBranch !== request.sourceBranch || parsed.mergeRequest.target !== request.target) {
      throw new GitLabError('GitLab created a merge request for another branch pair');
    }
    return this.#settled(parsed);
  }

  async getEvidence(mergeRequest: MergeRequest): Promise<Evidence> {
    const base = `/merge_requests/${mergeRequest.iid}`;
    const mr = this.#parse((await this.#client.request('GET', base)).body);
    if (
      mr.mergeRequest.iid !== mergeRequest.iid ||
      mr.mergeRequest.sourceBranch !== mergeRequest.sourceBranch ||
      mr.mergeRequest.target !== mergeRequest.target
    ) {
      throw new GitLabError('the merge request no longer matches the recorded branch pair');
    }
    // The revision comes from GitLab, never from the caller. While GitLab is still
    // processing, no revision is claimed, so readiness stays indeterminate.
    const processed = mr.diffHead === mr.sha && mr.detailed !== 'preparing';
    const revision = processed ? mr.sha : 'unprocessed';

    const [pipeline, approvals, discussions] = await Promise.all([
      this.#pipeline(base, mr.sha, processed),
      this.#approvals(base, revision),
      this.#discussions(base),
    ]);
    const open = (discussions ?? []).filter((d) => d.resolvable && !d.resolved);
    const findings: Finding[] = open.map((d) => ({ id: `discussion:${d.id}`, summary: d.summary }));
    return {
      revision,
      target: mr.mergeRequest.target,
      mergeable: mergeability(mr),
      review: {
        revision,
        status: discussions === null ? 'pending' : open.length > 0 ? 'changes-requested' : 'passed',
        findings,
      },
      pipeline,
      approvals,
      discussions: discussions === null ? null : discussions.map(({ id, resolvable, resolved }) => ({ id, resolvable, resolved })),
    };
  }

  // --- merge request lookup ---------------------------------------------------

  async #find(request: { sourceBranch: string; target: string }): Promise<Parsed | undefined> {
    const items = await this.#client.list('/merge_requests', {
      state: 'opened',
      source_branch: request.sourceBranch,
      target_branch: request.target,
    });
    // GitLab filters, but the answer is checked again: another pair, a closed one or a fork is not ours.
    // Dropped before parsing, so that someone else's entry cannot block the lookup.
    const matches = items.filter((item) => !isForeign(item, request)).map((item) => this.#parse(item));
    if (matches.length > 1) throw new GitLabError('more than one open merge request exists for this branch pair');
    return matches[0];
  }

  #parse(value: unknown): Parsed {
    if (!isObject(value)) throw new GitLabError('unexpected merge request payload');
    const iid = int(value['iid']);
    const url = str(value['web_url']);
    const source = str(value['source_branch']);
    const target = str(value['target_branch']);
    const sha = str(value['sha']);
    const state = str(value['state']);
    if (iid === undefined || iid < 1 || !url || !source || !target || !state || sha === undefined || !HEX.test(sha)) {
      throw new GitLabError('merge request payload is missing required fields');
    }
    // A merge request from a fork carries the same branch name but other code.
    const project = int(value['project_id']);
    if (project === undefined || int(value['source_project_id']) !== project) {
      throw new GitLabError('merge request does not come from the same project');
    }
    if (!url.startsWith(`${this.#pin.origin}/`) || clean(url, 2000) !== url) throw new GitLabError('merge request URL is outside the pinned host');
    const diff = value['diff_refs'];
    return {
      mergeRequest: { iid, url, sourceBranch: source, target },
      sha,
      diffHead: isObject(diff) ? str(diff['head_sha']) : undefined,
      state,
      detailed: str(value['detailed_merge_status']),
    };
  }

  /** Turns a merge request into the port shape once GitLab has processed the last push. */
  async #settled(first: Parsed): Promise<MergeRequest> {
    const { attempts, delayMs } = this.#options.processing ?? { attempts: 5, delayMs: 1000 };
    const sleep = this.#options.sleep ?? ((ms: number) => new Promise<void>((done) => setTimeout(done, ms)));
    let current = first;
    for (let attempt = 1; ; attempt += 1) {
      if (await this.#isProcessed(current)) return { ...current.mergeRequest, headRevision: current.sha };
      if (attempt >= attempts) break;
      await sleep(delayMs);
      const refreshed = await this.#client.request('GET', `/merge_requests/${current.mergeRequest.iid}`);
      current = this.#parse(refreshed.body);
    }
    throw new GitLabPending('GitLab has not finished processing the pushed revision');
  }

  async #isProcessed(mr: Parsed): Promise<boolean> {
    if (mr.diffHead !== mr.sha || mr.detailed === 'preparing') return false;
    try {
      const branch = await this.#client.request('GET', `/repository/branches/${encodeURIComponent(mr.mergeRequest.sourceBranch)}`);
      const commit = isObject(branch.body) ? branch.body['commit'] : undefined;
      return isObject(commit) && commit['id'] === mr.sha;
    } catch {
      return false;
    }
  }

  // --- evidence facets: a failed read is unknown, not empty -----------------------

  async #pipeline(base: string, mrSha: string, processed: boolean): Promise<Evidence['pipeline']> {
    if (!processed) return null;
    try {
      const pipelines: { id: number; sha: string; status: unknown }[] = [];
      for (const item of await this.#client.list(`${base}/pipelines`)) {
        const id = isObject(item) ? int(item['id']) : undefined;
        const sha = isObject(item) ? str(item['sha']) : undefined;
        // An entry we cannot read might be the newest one.
        if (!isObject(item) || id === undefined || !sha || !HEX.test(sha)) return null;
        pipelines.push({ id, sha, status: item['status'] });
      }
      if (pipelines.length === 0) return null;
      const latest = pipelines.reduce((a, b) => (b.id > a.id ? b : a));
      const jobs: CiJob[] = [];
      for (const item of await this.#client.list(`/pipelines/${latest.id}/jobs`)) {
        if (!isObject(item) || !str(item['name'])) return null;
        jobs.push({ name: clean(item['name'], 100), requiredness: requiredness(item['allow_failure']), status: jobStatus(item['status']) });
      }
      // Trigger jobs are not in the jobs list, and may succeed while the downstream pipeline does not.
      for (const item of await this.#client.list(`/pipelines/${latest.id}/bridges`)) {
        if (!isObject(item) || !str(item['name'])) return null;
        const own = jobStatus(item['status']);
        const downstream = item['downstream_pipeline'];
        let status = own;
        if (own === 'success') status = isObject(downstream) ? jobStatus(downstream['status']) : 'running';
        jobs.push({ name: clean(item['name'], 100), requiredness: requiredness(item['allow_failure']), status });
      }
      // The pipeline's own verdict counts too: it covers whatever the two lists do not show.
      if (latest.status !== 'success') {
        jobs.push({ name: 'pipeline status', requiredness: 'required', status: jobStatus(latest.status) });
      }
      return { revision: latest.sha, jobs };
    } catch {
      return null;
    }
  }

  async #approvals(base: string, revision: string): Promise<Evidence['approvals']> {
    const unknown = { revision, required: null, given: null };
    try {
      const body = (await this.#client.request('GET', `${base}/approvals`)).body;
      if (!isObject(body)) return unknown;
      const required = int(body['approvals_required']);
      const left = int(body['approvals_left']);
      const approved = body['approved'];
      const approvedBy = body['approved_by'];
      if (required === undefined || left === undefined || typeof approved !== 'boolean' || !Array.isArray(approvedBy)) return unknown;
      // GitLab decides what counts: `approved_by` may include approvals that satisfy no rule.
      const given = required - left;
      if (required < 0 || left < 0 || given < 0 || approved !== (left === 0) || approvedBy.length < given) return unknown;
      // Approvals on an older revision would count if the project keeps them after a push.
      if (required > 0 && !this.#options.approvalsResetOnPush) return unknown;
      return { revision, required, given };
    } catch {
      return unknown;
    }
  }

  async #discussions(base: string): Promise<{ id: string; resolvable: boolean; resolved: boolean; summary: string }[] | null> {
    try {
      const items = await this.#client.list(`${base}/discussions`);
      const out: { id: string; resolvable: boolean; resolved: boolean; summary: string }[] = [];
      for (const item of items) {
        if (!isObject(item)) return null;
        const id = str(item['id']);
        const notes = item['notes'];
        if (!id || !/^[0-9a-f]{8,64}$/.test(id) || !Array.isArray(notes) || notes.length === 0) return null;
        const objects = notes.filter(isObject);
        if (objects.length !== notes.length) return null;
        const resolvables = objects.filter((n) => n['resolvable'] === true);
        const resolvable = resolvables.length > 0;
        out.push({
          id,
          resolvable,
          resolved: resolvable && resolvables.every((n) => n['resolved'] === true),
          summary: clean(objects[0]!['body']) || 'unresolved discussion',
        });
      }
      return out;
    } catch {
      return null;
    }
  }
}

/** An entry that is provably not this delivery's merge request. Anything unclear is kept and must parse. */
function isForeign(item: unknown, request: { sourceBranch: string; target: string }): boolean {
  if (!isObject(item)) return false;
  const differs = (value: unknown, expected: string) => typeof value === 'string' && value !== expected;
  // A fork (or a deleted one, with a null source project) carries the same branch name but other code.
  const fork = int(item['project_id']) !== undefined && item['source_project_id'] !== undefined && item['source_project_id'] !== item['project_id'];
  return fork || differs(item['source_branch'], request.sourceBranch) || differs(item['target_branch'], request.target) || differs(item['state'], 'opened');
}

function mergeability(mr: Parsed): Evidence['mergeable'] {
  if (mr.state !== 'opened') return 'no';
  switch (mr.detailed) {
    case 'mergeable':
      return 'yes';
    case 'conflict':
    case 'need_rebase':
    case 'not_open':
    case 'draft_status':
      return 'no';
    default:
      return 'unknown';
  }
}

function requiredness(allowFailure: unknown): CiJob['requiredness'] {
  return allowFailure === false ? 'required' : allowFailure === true ? 'optional' : 'unknown';
}

function jobStatus(status: unknown): CiJob['status'] {
  switch (status) {
    case 'success':
    case 'failed':
    case 'canceled':
    case 'skipped':
      return status;
    default:
      // pending, running, created, manual, anything new: not finished, so not known to be good.
      return 'running';
  }
}
