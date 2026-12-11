/** Delivery use cases. State is in memory; durability and reconciliation are S2. */
import { type Approval, type ApprovalBinding, sameBinding } from '../domain/approval.js';
import { canTransition, DeliveryError, type DeliveryState } from '../domain/delivery.js';
import { evaluateReadiness, type Finding, type Readiness } from '../domain/readiness.js';
import type { MergeRequest, Ports, Snapshot } from './ports.js';

export const REVIEW_WINDOW_MS = 20 * 60 * 1000;
export const MAX_CORRECTION_CYCLES = 5;

export type ActionRequest =
  | { readonly id: string; readonly kind: 'select-target'; readonly options: readonly string[] }
  | { readonly id: string; readonly kind: 'validate-correction'; readonly binding: ApprovalBinding };

export interface DeliveryEvent {
  readonly at: number;
  readonly type: string;
  readonly detail: string;
}

export interface DeliveryView {
  readonly id: string;
  readonly projectId: string;
  readonly state: DeliveryState;
  readonly cycle: number;
  readonly target: string | undefined;
  readonly publishedRevision: string | undefined;
  readonly mergeRequest: MergeRequest | undefined;
  readonly pendingRequest: ActionRequest | undefined;
  readonly readiness: Readiness | undefined;
  readonly reason: string | undefined;
  readonly events: readonly DeliveryEvent[];
}

export class Delivery {
  #state: DeliveryState = 'Created';
  #cycle = 0;
  #requests = 0;
  #target: string | undefined;
  #initialContentId: string | undefined;
  #validatedContentId: string | undefined;
  #publishedRevision: string | undefined;
  #mergeRequest: MergeRequest | undefined;
  #pending: ActionRequest | undefined;
  #approval: Approval | undefined;
  #findings: readonly Finding[] = [];
  #readiness: Readiness | undefined;
  #reason: string | undefined;
  #monitoringSince = 0;
  #events: DeliveryEvent[] = [];
  #queue: Promise<unknown> = Promise.resolve();

  constructor(
    readonly id: string,
    readonly projectId: string,
    private readonly ports: Ports,
  ) {}

  view(): DeliveryView {
    return {
      id: this.id,
      projectId: this.projectId,
      state: this.#state,
      cycle: this.#cycle,
      target: this.#target,
      publishedRevision: this.#publishedRevision,
      mergeRequest: this.#mergeRequest,
      pendingRequest: this.#pending,
      readiness: this.#readiness,
      reason: this.#reason,
      events: [...this.#events],
    };
  }

  start(): Promise<void> {
    return this.#run(async () => {
      this.#require('Created');
      this.#initialContentId = (await this.ports.repository.inspect()).contentId;
      this.#move('Active', 'DeliveryStarted');
      const findings = await this.ports.agent.review();
      if (findings.length > 0) {
        this.#findings = findings;
        await this.ports.agent.fix(findings);
      }
      if (!(await this.#validate())) return;
      const options = await this.ports.gitlab.listBranches();
      this.#ask({ id: this.#nextRequestId(), kind: 'select-target', options });
    });
  }

  /** The target is always an explicit human choice (FR-07). */
  selectTarget(requestId: string, branch: string): Promise<void> {
    return this.#run(async () => {
      const request = this.#requirePending(requestId, 'select-target');
      if (!request.options.includes(branch)) throw new DeliveryError(`unknown target branch: ${branch}`);
      this.#pending = undefined;
      this.#target = branch;
      this.#move('Active', 'TargetSelected', branch);
      await this.#publishOrRequestValidation();
    });
  }

  approve(requestId: string): Promise<void> {
    return this.#run(async () => {
      const { binding } = this.#requirePending(requestId, 'validate-correction');
      this.#pending = undefined;
      this.#move('Active', 'FunctionalApprovalGranted', requestId);
      this.#approval = { ...binding, requestId, decidedAt: this.ports.now() };
      await this.#publishOrRequestValidation();
    });
  }

  reject(requestId: string, feedback: string): Promise<void> {
    return this.#run(async () => {
      this.#requirePending(requestId, 'validate-correction');
      this.#pending = undefined;
      this.#move('Active', 'FunctionalApprovalRejected', feedback);
      await this.ports.agent.fix(this.#findings, feedback);
      if (await this.#validate()) await this.#requestValidation();
    });
  }

  /** Polls external evidence once. Silence is never success (INV-15). */
  observe(): Promise<void> {
    return this.#run(() => this.#observe());
  }

  resume(): Promise<void> {
    return this.#run(async () => {
      this.#require('Paused');
      this.#monitoringSince = this.ports.now();
      this.#reason = undefined;
      this.#move('Monitoring', 'DeliveryResumed');
    });
  }

  /** Re-reads evidence first: readiness is reversible (INV-20, INV-21). */
  complete(): Promise<void> {
    return this.#run(async () => {
      this.#require('MergeReady');
      await this.#observe();
      if (this.view().state === 'MergeReady') this.#move('Completed', 'DeliveryCompleted', 'not merged');
    });
  }

  /** Stops future work and leaves external effects untouched (INV-42). */
  cancel(): Promise<void> {
    return this.#run(async () => {
      if (this.#state === 'Cancelled') return;
      if (!canTransition(this.#state, 'Cancelled')) throw new DeliveryError(`cannot cancel a ${this.#state} delivery`);
      this.#pending = undefined;
      this.#approval = undefined;
      this.#move('Cancelled', 'DeliveryCancelled');
    });
  }

  async #observe(): Promise<void> {
    if (this.#state !== 'Monitoring' && this.#state !== 'MergeReady') {
      throw new DeliveryError(`cannot observe a ${this.#state} delivery`);
    }
    const mergeRequest = this.#mergeRequest!;
    const evidence = await this.ports.gitlab.getEvidence(mergeRequest);
    const readiness = evaluateReadiness(evidence, { revision: this.#publishedRevision!, target: this.#target! });
    this.#readiness = readiness;

    if (readiness.result === 'ready') {
      if (this.#state === 'Monitoring') this.#move('MergeReady', 'DeliveryMarkedMergeReady', this.#publishedRevision!);
      return;
    }
    if (this.#state === 'MergeReady') {
      this.#monitoringSince = this.ports.now();
      this.#move('Monitoring', 'MergeReadinessInvalidated', readiness.blockers.join('; '));
    }
    if (readiness.actionable.length > 0) {
      await this.#correct(readiness.actionable);
    } else if (this.ports.now() - this.#monitoringSince >= REVIEW_WINDOW_MS) {
      this.#pause(`review window elapsed: ${readiness.blockers.join('; ')}`);
    }
  }

  async #correct(findings: readonly Finding[]): Promise<void> {
    if (this.#cycle >= MAX_CORRECTION_CYCLES) {
      this.#pause('correction cycle limit reached; human reassessment required');
      return;
    }
    this.#cycle += 1;
    this.#findings = findings;
    this.#move('Active', 'CorrectionStarted', findings.map((f) => f.summary).join('; '));
    await this.ports.agent.fix(findings);
    if (await this.#validate()) await this.#requestValidation();
  }

  /** Content the developer did not bring needs functional approval (INV-41). */
  #needsApproval(snapshot: Snapshot): boolean {
    return this.#publishedRevision !== undefined || snapshot.contentId !== this.#initialContentId;
  }

  #binding(snapshot: Snapshot): ApprovalBinding {
    return {
      projectId: this.projectId,
      deliveryId: this.id,
      cycle: this.#cycle,
      action: 'publish-correction',
      contentId: snapshot.contentId,
      baseRevision: snapshot.baseRevision,
      target: this.#target!,
    };
  }

  /** Required checks must pass on the exact content to be published (FR-05). */
  async #validate(): Promise<boolean> {
    const checks = await this.ports.repository.runChecks();
    if (!checks.passed) {
      this.#block('required checks failed');
      return false;
    }
    this.#validatedContentId = checks.contentId;
    return true;
  }

  async #requestValidation(): Promise<void> {
    const snapshot = await this.ports.repository.inspect();
    this.#ask({ id: this.#nextRequestId(), kind: 'validate-correction', binding: this.#binding(snapshot) });
  }

  async #publishOrRequestValidation(): Promise<void> {
    const snapshot = await this.ports.repository.inspect();
    const needsApproval = this.#needsApproval(snapshot);
    const approved = this.#approval !== undefined && sameBinding(this.#approval, this.#binding(snapshot));

    if (this.#approval !== undefined && !approved) {
      this.#approval = undefined;
      this.#record('ApprovalInvalidated', 'content or context changed after approval');
    }
    if (snapshot.contentId !== this.#validatedContentId && !(await this.#validate())) return;
    if (needsApproval && !approved) {
      await this.#requestValidation();
      return;
    }
    await this.#publish(snapshot);
  }

  async #publish(authorized: Snapshot): Promise<void> {
    const commit = await this.ports.repository.commit();
    this.#approval = undefined;
    // Verify the commit itself, not the earlier working tree (INV-08, INV-09).
    if (commit.contentId !== authorized.contentId) {
      this.#block('committed content differs from the authorized content; nothing was pushed');
      return;
    }
    await this.ports.repository.push(commit.revision);
    this.#publishedRevision = commit.revision;
    this.#mergeRequest = await this.ports.gitlab.createOrGetMergeRequest(this.#target!);
    this.#monitoringSince = this.ports.now();
    this.#readiness = undefined;
    this.#move('Monitoring', 'PublicationConfirmed', commit.revision);
  }

  /** Serializes commands so a decision cannot be applied twice (FR-20). */
  #run(command: () => Promise<void>): Promise<void> {
    const next = this.#queue.then(async () => {
      try {
        await command();
      } catch (error) {
        // An adapter failure leaves the outcome unknown: fail closed (INV-13).
        if (!(error instanceof DeliveryError) && canTransition(this.#state, 'Blocked')) {
          this.#block(`adapter failure, outcome unknown: ${error instanceof Error ? error.message : String(error)}`);
        }
        throw error;
      }
    });
    this.#queue = next.catch(() => undefined);
    return next;
  }

  #require(state: DeliveryState): void {
    if (this.#state !== state) throw new DeliveryError(`expected ${state}, delivery is ${this.#state}`);
  }

  #requirePending<K extends ActionRequest['kind']>(id: string, kind: K): Extract<ActionRequest, { kind: K }> {
    const pending = this.#pending;
    if (pending?.id !== id || pending.kind !== kind) {
      throw new DeliveryError(`request ${id} is not pending (stale or already decided)`);
    }
    return pending as Extract<ActionRequest, { kind: K }>;
  }

  #nextRequestId(): string {
    this.#requests += 1;
    return `${this.id}-action-${this.#requests}`;
  }

  #ask(request: ActionRequest): void {
    this.#pending = request;
    this.#move('AwaitingHuman', 'HumanActionRequested', `${request.kind} ${request.id}`);
  }

  #pause(reason: string): void {
    this.#reason = reason;
    this.#move('Paused', 'DeliveryPaused', reason);
  }

  #block(reason: string): void {
    this.#reason = reason;
    this.#pending = undefined;
    this.#approval = undefined;
    this.#move('Blocked', 'DeliveryBlocked', reason);
  }

  #move(to: DeliveryState, type: string, detail = ''): void {
    if (!canTransition(this.#state, to)) throw new Error(`invalid transition ${this.#state} -> ${to}`);
    this.#state = to;
    this.#record(type, detail);
  }

  #record(type: string, detail: string): void {
    this.#events.push({ at: this.ports.now(), type, detail });
  }
}
