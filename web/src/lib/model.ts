/** What the screens derive from delivery state. No state of its own. */
import type { DeliveryDto } from '../../../src/server/api.js';

export type ActionKind =
  | 'select-target'
  | 'validate-correction'
  | 'allow-more-corrections'
  | 'resume'
  | 'reconcile'
  | 'blocked'
  | 'complete';

export interface ActionItem {
  /** The pending request id, so a new request is always a new item. */
  readonly id: string;
  readonly kind: ActionKind;
  readonly delivery: DeliveryDto;
  /** False for choices the delivery does not wait on. */
  readonly required: boolean;
}

function kindOf(delivery: DeliveryDto): ActionKind | undefined {
  if (delivery.pendingRequest) return delivery.pendingRequest.kind;
  if (delivery.interrupted) return 'reconcile';
  if (delivery.state === 'Blocked') return 'blocked';
  if (delivery.state === 'Paused') return 'resume';
  if (delivery.state === 'MergeReady') return 'complete';
  return undefined;
}

export function actionItems(deliveries: readonly DeliveryDto[]): ActionItem[] {
  return deliveries
    .flatMap((delivery): ActionItem[] => {
      const kind = delivery.busy || !delivery.commandable ? undefined : kindOf(delivery);
      if (!kind) return [];
      const id = delivery.pendingRequest?.id ?? `${delivery.id}-${kind}`;
      return [{ id, kind, delivery, required: kind !== 'complete' }];
    })
    .sort((a, b) => Number(b.required) - Number(a.required) || lastEventAt(b.delivery) - lastEventAt(a.delivery));
}

export const lastEventAt = (delivery: DeliveryDto): number => delivery.events.at(-1)?.at ?? 0;

export const isOpen = (delivery: DeliveryDto): boolean =>
  delivery.state !== 'Completed' && delivery.state !== 'Cancelled';

export const DECISION_EVENTS = [
  'TargetSelected',
  'FunctionalApprovalGranted',
  'FunctionalApprovalRejected',
  'CorrectionLimitExtended',
  'DeliveryResumed',
  'ReconciliationStarted',
  'DeliveryCancelled',
  'DeliveryCompleted',
] as const;
export type DecisionEvent = (typeof DECISION_EVENTS)[number];

export interface Decision {
  readonly deliveryId: string;
  readonly at: number;
  readonly type: DecisionEvent;
  readonly detail: string;
}

/** The audited decisions, newest first, read from the saved history. */
export function decisions(deliveries: readonly DeliveryDto[]): Decision[] {
  return deliveries
    .flatMap((delivery) =>
      delivery.events
        .filter((event) => (DECISION_EVENTS as readonly string[]).includes(event.type))
        .map((event) => ({ ...event, type: event.type as DecisionEvent, deliveryId: delivery.id })),
    )
    .sort((a, b) => b.at - a.at);
}

/** Findings the current correction addresses, and feedback given on it so far. */
export function correctionContext(delivery: DeliveryDto): { findings: string | undefined; feedback: string[] } {
  const start = delivery.events.findLastIndex((event) => event.type === 'CorrectionStarted');
  const since = start < 0 ? delivery.events : delivery.events.slice(start);
  return {
    findings: start < 0 ? undefined : delivery.events[start]!.detail,
    feedback: since.filter((event) => event.type === 'FunctionalApprovalRejected').map((event) => event.detail),
  };
}

export const PHASES = {
  publish: ['prepare', 'target', 'publication'],
  correct: ['monitoring', 'correction', 'validation'],
  verify: ['republication', 'ready', 'completed'],
} as const;
export type Phase = keyof typeof PHASES;
export type Stage = (typeof PHASES)[Phase][number];
export type StageStatus = 'done' | 'current' | 'needs-you' | 'blocked' | 'not-reached';

const lastIndex = (delivery: DeliveryDto, ...types: string[]) =>
  delivery.events.findLastIndex((event) => types.includes(event.type));

/** Where the delivery is now; undefined once it was cancelled. */
export function currentStage(delivery: DeliveryDto): Stage | undefined {
  const { state, pendingRequest } = delivery;
  if (state === 'Cancelled') return undefined;
  if (state === 'Completed') return 'completed';
  if (state === 'MergeReady') return 'ready';
  if (state === 'Monitoring' || state === 'Paused') return 'monitoring';
  if (pendingRequest?.kind === 'select-target') return 'target';
  if (pendingRequest?.kind === 'validate-correction') return 'validation';
  if (pendingRequest?.kind === 'allow-more-corrections') return 'correction';
  if (lastIndex(delivery, 'TargetSelected') < 0) return 'prepare';
  const published = lastIndex(delivery, 'PublicationConfirmed');
  if (published < 0) return 'publication';
  const correcting = lastIndex(delivery, 'CorrectionStarted', 'FunctionalApprovalRejected');
  const approved = lastIndex(delivery, 'FunctionalApprovalGranted');
  return approved > correcting ? 'republication' : 'correction';
}

export function stageStatus(delivery: DeliveryDto, stage: Stage): StageStatus {
  if (stage === currentStage(delivery)) {
    if (delivery.state === 'Completed' || delivery.state === 'MergeReady') return 'done';
    if (delivery.state === 'Blocked' || delivery.interrupted) return 'blocked';
    if (delivery.state === 'AwaitingHuman' || delivery.state === 'Paused') return 'needs-you';
    return 'current';
  }
  const seen = (type: string) => delivery.events.filter((event) => event.type === type).length;
  const reached: Record<Stage, boolean> = {
    prepare: delivery.pendingRequest?.kind === 'select-target' || seen('TargetSelected') > 0,
    target: seen('TargetSelected') > 0,
    publication: seen('PublicationConfirmed') > 0,
    monitoring: seen('PublicationConfirmed') > 0,
    correction: seen('CorrectionStarted') > 0,
    validation: seen('FunctionalApprovalGranted') > 0,
    republication: seen('PublicationConfirmed') > 1,
    ready: seen('DeliveryMarkedMergeReady') > 0 && delivery.state === 'Completed',
    completed: false,
  };
  return reached[stage] ? 'done' : 'not-reached';
}
