/** Delivery lifecycle, following docs/domain/STATE_MACHINES.md (subset). */
export type DeliveryState =
  | 'Created'
  | 'Active'
  | 'AwaitingHuman'
  | 'Monitoring'
  | 'MergeReady'
  | 'Paused'
  | 'Blocked'
  | 'Completed'
  | 'Cancelled';

const TRANSITIONS: Record<DeliveryState, readonly DeliveryState[]> = {
  Created: ['Active', 'Blocked', 'Cancelled'],
  Active: ['AwaitingHuman', 'Monitoring', 'Paused', 'Blocked', 'Cancelled'],
  AwaitingHuman: ['Active', 'Blocked', 'Cancelled'],
  Monitoring: ['Active', 'MergeReady', 'Paused', 'Blocked', 'Cancelled'],
  MergeReady: ['Monitoring', 'Completed', 'Blocked', 'Cancelled'],
  Paused: ['Monitoring', 'Blocked', 'Cancelled'],
  Blocked: ['Active', 'Cancelled'], // Active only through reconciliation
  Completed: [],
  Cancelled: [],
};

export function canTransition(from: DeliveryState, to: DeliveryState): boolean {
  return TRANSITIONS[from].includes(to);
}

/** A rejected command. It never changes delivery state. */
export class DeliveryError extends Error {}
