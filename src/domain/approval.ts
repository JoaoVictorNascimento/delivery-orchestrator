/** What a functional approval is bound to (INV-07). */
export interface ApprovalBinding {
  readonly projectId: string;
  readonly repositoryId: string;
  readonly deliveryId: string;
  readonly cycle: number;
  readonly action: 'publish-correction';
  readonly contentId: string;
  readonly baseRevision: string;
  readonly target: string;
}

export interface Approval extends ApprovalBinding {
  readonly requestId: string;
  readonly decidedAt: number;
}

const BOUND_FIELDS = [
  'projectId',
  'repositoryId',
  'deliveryId',
  'cycle',
  'action',
  'contentId',
  'baseRevision',
  'target',
] as const satisfies readonly (keyof ApprovalBinding)[];

export function sameBinding(a: ApprovalBinding, b: ApprovalBinding): boolean {
  return BOUND_FIELDS.every((field) => a[field] === b[field]);
}
