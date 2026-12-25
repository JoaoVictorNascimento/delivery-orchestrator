/** Findings screen: its DTO and its route. A stub until its slice replaces the handler; only this file changes then. */
import type { Finding } from '../../domain/readiness.js';
import type { ScreenApi } from './types.js';

export interface FindingsDto {
  /** False while the screen is a stub: the lists are empty because nothing is implemented, not because nothing happened. */
  readonly available: boolean;
  readonly findings: readonly (Finding & { readonly deliveryId: string })[];
}

export const emptyFindings: FindingsDto = { available: false, findings: [] };

export function registerFindings(api: ScreenApi): void {
  api.get('/findings', async (): Promise<FindingsDto> => emptyFindings);
}
