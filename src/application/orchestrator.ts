/**
 * Delivery use cases. All state lives in one record that is saved before every
 * step. Each step first observes what already happened, so running it again
 * after a crash or a lost response does not repeat the effect.
 */
import { type Approval, type ApprovalBinding, sameBinding } from '../domain/approval.js';
import { canTransition, DeliveryError, type DeliveryState } from '../domain/delivery.js';
import { evaluateReadiness, type Finding, type Readiness } from '../domain/readiness.js';
import { type AgentExecution, type Commit, type DeliveryStore, executionOf, type MergeRequest, type Ports, type Snapshot } from './ports.js';

export const REVIEW_WINDOW_MS = 20 * 60 * 1000;
export const MAX_CORRECTION_CYCLES = 5;

export type ActionRequest =
  | { readonly id: string; readonly kind: 'select-target'; readonly options: readonly string[] }
  | { readonly id: string; readonly kind: 'validate-correction'; readonly binding: ApprovalBinding }
  | { readonly id: string; readonly kind: 'allow-more-corrections'; readonly cycle: number };

export interface DeliveryEvent {
  readonly at: number;
  readonly type: string;
  readonly detail: string;
}

export interface DeliveryView {
  readonly id: string;
  readonly projectId: string;
  /** Increases with every saved change; 0 means never saved. */
  readonly version: number;
  readonly state: DeliveryState;
  readonly cycle: number;
  readonly target: string | undefined;
  readonly publishedRevision: string | undefined;
  readonly mergeRequest: MergeRequest | undefined;
  readonly pendingRequest: ActionRequest | undefined;
  readonly readiness: Readiness | undefined;
  readonly reason: string | undefined;
  /** True when work stopped midway and reconcile() can continue it. */
  readonly interrupted: boolean;
  readonly events: readonly DeliveryEvent[];
}

type Next = 'select-target' | 'approval';

/** Work in progress. It outlives crashes and blocks until it finishes. */
type Step =
  | { readonly kind: 'prepare' }
  | {
      readonly kind: 'fix';
      readonly feedback?: string | undefined;
      readonly next: Next;
      /** Working copy before the agent ran; set before the agent is called. */
      readonly before?: Snapshot;
    }
  | { readonly kind: 'validate'; readonly next: Next }
  | { readonly kind: 'publish' }
  | { readonly kind: 'commit'; readonly authorized: Snapshot }
  | { readonly kind: 'push'; readonly revision: string; readonly branch: string }
  | { readonly kind: 'merge-request'; readonly revision: string; readonly branch: string };

/** Agent runs of one delivery, kept for history and usage (S7.0). Bounded. */
export interface ExecutionEntry {
  readonly at: number;
  readonly kind: 'review' | 'fix';
  readonly cycle: number;
  readonly execution: AgentExecution;
}
/** Older entries are dropped past this; `executionsDropped` counts them, so a total can say it is incomplete. */
export const MAX_EXECUTIONS = 200;

interface DeliveryRecord {
  /** 2 since S7.0; records of schema 1 are read as having no executions. */
  readonly schema: 2;
  readonly projectId: string;
  state: DeliveryState;
  cycle: number;
  cycleLimit: number;
  requests: number;
  repositoryId?: string;
  sourceBranch?: string;
  target?: string;
  initialContentId?: string;
  validatedContentId?: string;
  publishedRevision?: string;
  mergeRequest?: MergeRequest;
  pending?: ActionRequest | undefined;
  approval?: Approval | undefined;
  findings: readonly Finding[];
  readiness?: Readiness | undefined;
  reason?: string | undefined;
  monitoringSince: number;
  step?: Step | undefined;
  events: DeliveryEvent[];
  executions: ExecutionEntry[];
  /** Executions dropped by the cap; totals over `executions` are incomplete when this is above 0. */
  executionsDropped: number;
}

const newRecord = (projectId: string): DeliveryRecord => ({
  schema: 2,
  projectId,
  state: 'Created',
  cycle: 0,
  cycleLimit: MAX_CORRECTION_CYCLES,
  requests: 0,
  findings: [],
  monitoringSince: 0,
  events: [],
  executions: [],
  executionsDropped: 0,
});

function toView(id: string, version: number, r: DeliveryRecord): DeliveryView {
  return {
    id,
    projectId: r.projectId,
    version,
    state: r.state,
    cycle: r.cycle,
    target: r.target,
    publishedRevision: r.publishedRevision,
    mergeRequest: r.mergeRequest,
    pendingRequest: r.pending,
    readiness: r.readiness,
    reason: r.reason,
    interrupted: r.step !== undefined && (r.state === 'Active' || r.state === 'Blocked'),
    events: [...r.events],
  };
}

/**
 * The reader for every stored record. Schema 1 (before S7.0) is read as a
 * schema 2 record without executions; it is rewritten as schema 2 only by the
 * next save, never by reading.
 */
export function readRecord(id: string, stored: unknown): DeliveryRecord {
  const record = stored as (Omit<DeliveryRecord, 'schema' | 'executions' | 'executionsDropped'> & { schema: number; executions?: ExecutionEntry[]; executionsDropped?: number }) | null;
  if (record?.schema === 2) return { ...record, schema: 2, executions: record.executions ?? [], executionsDropped: record.executionsDropped ?? 0 };
  if (record?.schema === 1) return { ...record, schema: 2, executions: [], executionsDropped: 0 };
  throw new DeliveryError(`unsupported record schema for delivery ${id}`);
}

/**
 * Read-only views of every stored delivery. It has no effects. Without
 * `onUnreadable`, one unreadable record fails the call; with it, that record is
 * reported and skipped.
 */
export function listDeliveries(store: DeliveryStore, onUnreadable?: (id: string, error: unknown) => void): DeliveryView[] {
  const views: DeliveryView[] = [];
  for (const { id, version, record } of store.list()) {
    try {
      views.push(toView(id, version, readRecord(id, record)));
    } catch (error) {
      if (!onUnreadable) throw error;
      onUnreadable(id, error);
    }
  }
  return views;
}

/** Shared by every object for the same delivery, so that their commands never overlap. */
const queues = new WeakMap<DeliveryStore, Map<string, Promise<unknown>>>();

export class Delivery {
  #r: DeliveryRecord;
  #version = 0;

  /** Opens the stored delivery with this id, or a new one. Opening has no effects. */
  constructor(
    readonly id: string,
    readonly projectId: string,
    private readonly ports: Ports,
  ) {
    this.#r = newRecord(projectId);
    this.#load();
  }

  view(): DeliveryView {
    return toView(this.id, this.#version, this.#r);
  }

  start(): Promise<void> {
    return this.#run(async () => {
      this.#require('Created');
      this.#r.step = { kind: 'prepare' };
      this.#move('Active', 'DeliveryStarted');
      await this.#drive();
    });
  }

  /**
   * Continues an interrupted or blocked delivery. What is already done is
   * observed and kept; a cause that persists blocks the delivery again.
   */
  reconcile(): Promise<void> {
    return this.#run(async () => {
      const { state, step } = this.#r;
      if (!step || (state !== 'Active' && state !== 'Blocked')) {
        throw new DeliveryError(`nothing to reconcile in a ${state} delivery`);
      }
      this.#r.reason = undefined;
      if (state === 'Blocked') this.#move('Active', 'ReconciliationStarted', step.kind);
      else this.#record('ReconciliationStarted', step.kind);
      await this.#drive();
    });
  }

  /** The target is always an explicit human choice (FR-07). */
  selectTarget(requestId: string, branch: string): Promise<void> {
    return this.#run(async () => {
      const request = this.#requirePending(requestId, 'select-target');
      if (!request.options.includes(branch)) throw new DeliveryError(`unknown target branch: ${branch}`);
      this.#r.pending = undefined;
      this.#r.target = branch;
      this.#r.step = { kind: 'publish' };
      this.#move('Active', 'TargetSelected', branch);
      await this.#drive();
    });
  }

  approve(requestId: string): Promise<void> {
    return this.#run(async () => {
      const { binding } = this.#requirePending(requestId, 'validate-correction');
      this.#r.pending = undefined;
      this.#r.approval = { ...binding, requestId, decidedAt: this.ports.now() };
      this.#r.step = { kind: 'publish' };
      this.#move('Active', 'FunctionalApprovalGranted', requestId);
      await this.#drive();
    });
  }

  reject(requestId: string, feedback: string): Promise<void> {
    return this.#run(async () => {
      this.#requirePending(requestId, 'validate-correction');
      this.#r.pending = undefined;
      this.#r.step = { kind: 'fix', feedback, next: 'approval' };
      this.#move('Active', 'FunctionalApprovalRejected', feedback);
      await this.#drive();
    });
  }

  /** Records the human reassessment after the cycle limit. Cancel is the other choice. */
  allowMoreCorrections(requestId: string): Promise<void> {
    return this.#run(async () => {
      this.#requirePending(requestId, 'allow-more-corrections');
      this.#r.pending = undefined;
      this.#r.cycleLimit += MAX_CORRECTION_CYCLES;
      this.#r.monitoringSince = this.ports.now();
      this.#move('Active', 'CorrectionLimitExtended', String(this.#r.cycleLimit));
      this.#move('Monitoring', 'MonitoringResumed');
    });
  }

  /** Polls external evidence once. Silence is never success (INV-15). */
  observe(): Promise<void> {
    return this.#run(() => this.#observe());
  }

  resume(): Promise<void> {
    return this.#run(async () => {
      this.#require('Paused');
      this.#r.monitoringSince = this.ports.now();
      this.#r.reason = undefined;
      this.#move('Monitoring', 'DeliveryResumed');
    });
  }

  /**
   * Re-reads evidence first: readiness is reversible (INV-20, INV-21). It never
   * starts a correction; that is left to the next observe().
   */
  complete(): Promise<void> {
    return this.#run(async () => {
      this.#require('MergeReady');
      const readiness = await this.#refresh();
      if (readiness?.result === 'ready') this.#move('Completed', 'DeliveryCompleted', 'not merged');
    });
  }

  /** Stops future work and leaves external effects untouched (INV-42). */
  cancel(): Promise<void> {
    return this.#run(async () => {
      if (this.#r.state === 'Cancelled') return;
      if (!canTransition(this.#r.state, 'Cancelled')) {
        throw new DeliveryError(`cannot cancel a ${this.#r.state} delivery`);
      }
      this.#r.pending = undefined;
      this.#r.approval = undefined;
      this.#move('Cancelled', 'DeliveryCancelled');
    });
  }

  async #observe(): Promise<void> {
    if (this.#r.state !== 'Monitoring' && this.#r.state !== 'MergeReady') {
      throw new DeliveryError(`cannot observe a ${this.#r.state} delivery`);
    }
    const readiness = await this.#refresh();
    if (readiness === undefined || readiness.result === 'ready') return;
    if (readiness.actionable.length > 0) {
      await this.#correct(readiness.actionable);
    } else if (this.ports.now() - this.#r.monitoringSince >= REVIEW_WINDOW_MS) {
      this.#pause(`review window elapsed: ${readiness.blockers.join('; ')}`);
    }
  }

  /** Reads and evaluates evidence. A failed read pauses; it changed nothing remotely. */
  async #refresh(): Promise<Readiness | undefined> {
    let evidence;
    try {
      evidence = await this.ports.gitlab.getEvidence(this.#r.mergeRequest!);
    } catch (error) {
      this.#r.readiness = undefined;
      this.#leaveMergeReady('evidence unavailable');
      this.#pause(`evidence unavailable: ${error instanceof Error ? error.message : String(error)}`);
      return undefined;
    }
    const current = { revision: this.#r.publishedRevision!, target: this.#r.target! };
    const readiness = evaluateReadiness(evidence, current);
    this.#r.readiness = readiness;

    if (readiness.result !== 'ready') this.#leaveMergeReady(readiness.blockers.join('; '));
    else if (this.#r.state === 'Monitoring') {
      this.#move('MergeReady', 'DeliveryMarkedMergeReady', current.revision);
    }
    return readiness;
  }

  #leaveMergeReady(reason: string): void {
    if (this.#r.state !== 'MergeReady') return;
    this.#r.monitoringSince = this.ports.now();
    this.#move('Monitoring', 'MergeReadinessInvalidated', reason);
  }

  async #correct(findings: readonly Finding[]): Promise<void> {
    if (this.#r.cycle >= this.#r.cycleLimit) {
      this.#move('Active', 'CorrectionLimitReached', String(this.#r.cycle));
      this.#ask({ id: this.#nextRequestId(), kind: 'allow-more-corrections', cycle: this.#r.cycle });
      return;
    }
    this.#r.cycle += 1;
    this.#r.findings = findings;
    this.#r.step = { kind: 'fix', next: 'approval' };
    this.#move('Active', 'CorrectionStarted', findings.map((f) => f.summary).join('; '));
    await this.#drive();
  }

  /** Runs steps until a human is needed, the delivery blocks or it is published. */
  async #drive(): Promise<void> {
    while (this.#r.state === 'Active' && this.#r.step) {
      this.#save(); // the intent is durable before any effect
      await this.#perform(this.#r.step);
    }
  }

  async #perform(step: Step): Promise<void> {
    // Bound by the first step, which only reads; also binds records saved before S4.
    this.#r.repositoryId ??= this.ports.repository.id;
    if (this.#r.repositoryId !== this.ports.repository.id) {
      this.#block('this delivery belongs to another repository; nothing was done');
      return;
    }
    // Also before validate, commit and push: a reconcile must not step past what an agent run left behind.
    if (this.ports.agent.verifyIntegrity) await this.ports.agent.verifyIntegrity();
    switch (step.kind) {
      case 'prepare':
        return this.#prepare();
      case 'fix':
        return this.#fix(step);
      case 'validate':
        return this.#validateAndAsk(step.next);
      case 'publish':
        return this.#authorize();
      case 'commit':
        return this.#commit(step.authorized);
      case 'push':
        return this.#push(step.revision, step.branch);
      case 'merge-request':
        return this.#openMergeRequest(step.revision, step.branch);
    }
  }

  async #prepare(): Promise<void> {
    const initial = await this.ports.repository.inspect();
    this.#r.initialContentId = initial.contentId;
    this.#r.sourceBranch = initial.branch;
    const review = await this.#agentRun('review', () => this.ports.agent.review());
    this.#r.findings = review.findings;
    this.#recordExecution('review', review.execution);
    this.#r.step =
      this.#r.findings.length > 0
        ? { kind: 'fix', next: 'select-target', before: initial }
        : { kind: 'validate', next: 'select-target' };
  }

  /** The agent never runs twice on top of changes it may already have made (NFR-03). */
  async #fix(step: Extract<Step, { kind: 'fix' }>): Promise<void> {
    const current = await this.ports.repository.inspect();
    const before = step.before ?? current;
    if (!step.before) {
      this.#r.step = { ...step, before };
      this.#save();
    }
    if (current.branch !== before.branch || current.baseRevision !== before.baseRevision) {
      this.#block('branch or HEAD changed during a correction');
      return;
    }
    if (current.contentId === before.contentId) {
      const fixed = await this.#agentRun('fix', () => this.ports.agent.fix(this.#r.findings, step.feedback));
      this.#recordExecution('fix', fixed.execution);
    } else {
      this.#record('ExistingChangesKept', 'working copy already changed; sent to validation');
    }
    this.#r.step = { kind: 'validate', next: step.next };
  }

  /** Content the developer did not bring needs functional approval (INV-41). */
  #needsApproval(snapshot: Snapshot): boolean {
    return this.#r.publishedRevision !== undefined || snapshot.contentId !== this.#r.initialContentId;
  }

  #binding(snapshot: Snapshot): ApprovalBinding {
    return {
      projectId: this.projectId,
      repositoryId: this.ports.repository.id,
      deliveryId: this.id,
      cycle: this.#r.cycle,
      action: 'publish-correction',
      contentId: snapshot.contentId,
      baseRevision: snapshot.baseRevision,
      target: this.#r.target!,
    };
  }

  /** Required checks must pass on the exact content to be published (FR-05). */
  async #validate(): Promise<Snapshot | undefined> {
    const snapshot = await this.ports.repository.inspect();
    const checks = await this.ports.repository.runChecks();
    if (!checks.passed) {
      this.#block('required checks failed');
      return undefined;
    }
    if (checks.contentId !== snapshot.contentId) {
      this.#block('checks ran against different content');
      return undefined;
    }
    this.#r.validatedContentId = snapshot.contentId;
    return snapshot;
  }

  #requestApproval(validated: Snapshot): void {
    this.#ask({ id: this.#nextRequestId(), kind: 'validate-correction', binding: this.#binding(validated) });
  }

  async #validateAndAsk(next: Next): Promise<void> {
    const validated = await this.#validate();
    if (!validated) return;
    if (next === 'approval') {
      if (!validated.uncommitted && validated.baseRevision === this.#r.publishedRevision) {
        this.#r.step = undefined;
        this.#pause('the correction produced no change to publish');
        return;
      }
      this.#requestApproval(validated);
      return;
    }
    const options = await this.ports.gitlab.listBranches();
    this.#ask({ id: this.#nextRequestId(), kind: 'select-target', options });
  }

  async #authorize(): Promise<void> {
    let snapshot: Snapshot | undefined = await this.ports.repository.inspect();
    if (snapshot.contentId !== this.#r.validatedContentId) snapshot = await this.#validate();
    if (!snapshot) return;
    if (snapshot.branch !== this.#r.sourceBranch) {
      this.#block(`working branch changed from ${this.#r.sourceBranch} to ${snapshot.branch}`);
      return;
    }

    const { approval } = this.#r;
    const approved = approval !== undefined && sameBinding(approval, this.#binding(snapshot));
    if (approval !== undefined && !approved) {
      this.#r.approval = undefined;
      this.#record('ApprovalInvalidated', 'content or context changed after approval');
    }
    if (this.#needsApproval(snapshot) && !approved) {
      this.#requestApproval(snapshot);
      return;
    }
    this.#r.step = { kind: 'commit', authorized: snapshot };
  }

  async #commit(authorized: Snapshot): Promise<void> {
    const current = await this.ports.repository.inspect();
    let commit: Commit | undefined;
    if (current.baseRevision !== authorized.baseRevision) {
      commit = await this.ports.repository.head(); // possibly made before an interruption
    } else if (current.contentId !== authorized.contentId || current.branch !== authorized.branch) {
      this.#r.step = { kind: 'publish' }; // authorization no longer applies
      return;
    } else if (!current.uncommitted) {
      // The authorized content is already committed: publish HEAD as it is.
      this.#r.approval = undefined;
      this.#r.step = { kind: 'push', revision: current.baseRevision, branch: current.branch };
      return;
    } else {
      commit = await this.ports.repository.commit(authorized);
      if (!commit) {
        this.#block('the working copy changed before the commit; nothing was committed');
        return;
      }
    }
    // Verify the commit itself, not the earlier working tree (INV-08, INV-09).
    if (
      commit?.contentId !== authorized.contentId ||
      commit.parent !== authorized.baseRevision ||
      commit.branch !== authorized.branch
    ) {
      this.#block('commit differs from the authorized content, base or branch; nothing was pushed');
      return;
    }
    this.#r.approval = undefined;
    this.#r.step = { kind: 'push', revision: commit.revision, branch: commit.branch };
  }

  async #push(revision: string, branch: string): Promise<void> {
    if (!(await this.ports.repository.remoteContains(branch, revision))) {
      const published = this.#r.publishedRevision;
      if (published !== undefined && (await this.ports.repository.remoteHead(branch)) !== published) {
        this.#block('remote branch no longer holds the last published revision; nothing was pushed');
        return;
      }
      await this.ports.repository.push({ revision, sourceBranch: branch, target: this.#r.target! });
    }
    this.#r.publishedRevision = revision;
    this.#r.step = { kind: 'merge-request', revision, branch };
  }

  /** Looks for the merge request first, so a lost response never duplicates it. */
  async #openMergeRequest(revision: string, branch: string): Promise<void> {
    const request = { sourceBranch: branch, target: this.#r.target! };
    const existing = await this.ports.gitlab.findMergeRequest(request);
    const known = this.#r.mergeRequest;
    if (known && existing?.iid !== known.iid) {
      this.#block(`merge request ${known.iid} is no longer open for this branch and target`);
      return;
    }
    const mergeRequest = existing ?? (await this.ports.gitlab.createMergeRequest(request));
    if (
      mergeRequest.sourceBranch !== request.sourceBranch ||
      mergeRequest.target !== request.target ||
      mergeRequest.headRevision !== revision
    ) {
      this.#block('merge request does not match the published branch, target and revision');
      return;
    }
    this.#r.mergeRequest = mergeRequest;
    this.#r.monitoringSince = this.ports.now();
    this.#r.readiness = undefined;
    this.#r.step = undefined;
    this.#move('Monitoring', 'PublicationConfirmed', revision);
  }

  /** Serializes commands so a decision cannot be applied twice (FR-20). */
  #run(command: () => Promise<void>): Promise<void> {
    const byId = queues.get(this.ports.store) ?? new Map<string, Promise<unknown>>();
    queues.set(this.ports.store, byId);
    const next = (byId.get(this.id) ?? Promise.resolve()).then(async () => {
      this.#load();
      try {
        await command();
        this.#save();
      } catch (error) {
        // An adapter failure leaves the outcome unknown: fail closed (INV-13).
        if (!(error instanceof DeliveryError) && canTransition(this.#r.state, 'Blocked')) {
          this.#block(`adapter failure, outcome unknown: ${error instanceof Error ? error.message : String(error)}`);
          try {
            this.#save();
          } catch {
            this.#load(); // the last saved checkpoint stands
          }
        }
        throw error;
      }
    });
    byId.set(
      this.id,
      next.catch(() => undefined),
    );
    return next;
  }

  #load(): void {
    const stored = this.ports.store.load(this.id);
    if (!stored) return;
    const record = readRecord(this.id, stored.record);
    if (record.projectId !== this.projectId) {
      throw new DeliveryError(`delivery ${this.id} belongs to another project`);
    }
    this.#r = record;
    this.#version = stored.version;
  }

  /** A failed run is recorded too, in memory; the failure handling of #run saves it together with the block. */
  async #agentRun<T extends { execution: AgentExecution }>(kind: 'review' | 'fix', run: () => Promise<T>): Promise<T> {
    try {
      return await run();
    } catch (error) {
      const execution = executionOf(error);
      if (execution) this.#recordExecution(kind, execution);
      throw error;
    }
  }

  #recordExecution(kind: 'review' | 'fix', execution: AgentExecution): void {
    const all = [...this.#r.executions, { at: this.ports.now(), kind, cycle: this.#r.cycle, execution }];
    const dropped = Math.max(0, all.length - MAX_EXECUTIONS);
    this.#r.executions = all.slice(dropped);
    this.#r.executionsDropped += dropped;
  }

  #save(): void {
    this.#version = this.ports.store.save(this.id, this.#version, this.#r);
  }

  #require(state: DeliveryState): void {
    if (this.#r.state !== state) throw new DeliveryError(`expected ${state}, delivery is ${this.#r.state}`);
  }

  #requirePending<K extends ActionRequest['kind']>(id: string, kind: K): Extract<ActionRequest, { kind: K }> {
    const { pending } = this.#r;
    if (pending?.id !== id || pending.kind !== kind) {
      throw new DeliveryError(`request ${id} is not pending (stale or already decided)`);
    }
    return pending as Extract<ActionRequest, { kind: K }>;
  }

  #nextRequestId(): string {
    this.#r.requests += 1;
    return `${this.id}-action-${this.#r.requests}`;
  }

  #ask(request: ActionRequest): void {
    this.#r.pending = request;
    this.#r.step = undefined;
    this.#move('AwaitingHuman', 'HumanActionRequested', `${request.kind} ${request.id}`);
  }

  #pause(reason: string): void {
    this.#r.reason = reason;
    this.#move('Paused', 'DeliveryPaused', reason);
  }

  /** Keeps the step, so that reconcile() knows what was being done. */
  #block(reason: string): void {
    this.#r.reason = reason;
    this.#r.pending = undefined;
    this.#r.approval = undefined;
    this.#move('Blocked', 'DeliveryBlocked', reason);
  }

  #move(to: DeliveryState, type: string, detail = ''): void {
    if (!canTransition(this.#r.state, to)) throw new Error(`invalid transition ${this.#r.state} -> ${to}`);
    this.#r.state = to;
    this.#record(type, detail);
  }

  #record(type: string, detail: string): void {
    this.#r.events.push({ at: this.ports.now(), type, detail });
  }
}
