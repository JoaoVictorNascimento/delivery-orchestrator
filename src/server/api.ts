/** What the control center server and its web client exchange (ADR-010). */
import type { ScenarioId } from '../adapters/fake/scenario-ids.js';
import type { DeliveryView } from '../application/orchestrator.js';

export type { ScenarioId };

export interface DeliveryDto extends DeliveryView {
  /** Number of recorded events. Commands without a request id must quote it. */
  readonly revision: number;
  /** null: not created by the control center. */
  readonly scenario: ScenarioId | null;
  /** True while a command for this delivery is running. */
  readonly busy: boolean;
  /** False when the synthetic world is missing, so no command can run. */
  readonly commandable: boolean;
}

export interface StateSnapshot {
  /** True for synthetic worlds, which must be shown as such; false when real adapters are composed. */
  readonly simulated: boolean;
  readonly deliveries: readonly DeliveryDto[];
}

/** Decisions answer one pending request, so each can be applied only once. */
export type Command =
  | { readonly type: 'select-target'; readonly requestId: string; readonly branch: string }
  | { readonly type: 'approve'; readonly requestId: string }
  | { readonly type: 'reject'; readonly requestId: string; readonly feedback: string }
  | { readonly type: 'allow-more-corrections'; readonly requestId: string }
  | { readonly type: 'resume' | 'reconcile' | 'cancel' | 'complete'; readonly revision: number };

export const FEEDBACK_MAX_LENGTH = 2000;

export interface ApiError {
  readonly code: 'invalid' | 'unauthorized' | 'forbidden' | 'not-found' | 'conflict' | 'failed';
  readonly message: string;
}
