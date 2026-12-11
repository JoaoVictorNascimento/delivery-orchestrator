/**
 * A decision is answered before the new state is published, so for a moment the
 * screen still shows the request as open. What was decided stays locked until a
 * snapshot shows that it no longer applies.
 */
import type { Command, StateSnapshot } from '../../../src/server/api.js';

/** What a command acts on: a pending request, or a revision of the delivery. */
export interface Target {
  readonly deliveryId: string;
  readonly requestId?: string;
  readonly revision?: number;
}

export const targetOf = (deliveryId: string, command: Command): Target =>
  'requestId' in command ? { deliveryId, requestId: command.requestId } : { deliveryId, revision: command.revision };

export const isLocked = (locks: readonly Target[], target: Target) =>
  locks.some(
    (lock) =>
      lock.deliveryId === target.deliveryId && lock.requestId === target.requestId && lock.revision === target.revision,
  );

/** Drops the locks that the snapshot shows are no longer needed. */
export function pruneLocks(locks: readonly Target[], snapshot: StateSnapshot): Target[] {
  return locks.filter((lock) => {
    const delivery = snapshot.deliveries.find((candidate) => candidate.id === lock.deliveryId);
    if (!delivery) return false;
    if (lock.requestId !== undefined) return delivery.pendingRequest?.id === lock.requestId;
    return delivery.revision === lock.revision;
  });
}
