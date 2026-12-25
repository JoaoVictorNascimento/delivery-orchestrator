/** History screen: its DTO and its route. A stub until its slice replaces the handler; only this file changes then. */
import type { ScreenApi } from './types.js';

export interface HistoryDto {
  /** False while the screen is a stub: the lists are empty because nothing is implemented, not because nothing happened. */
  readonly available: boolean;
  readonly deliveries: readonly { readonly id: string; readonly state: string; readonly updatedAt: number | null }[];
}

export const emptyHistory: HistoryDto = { available: false, deliveries: [] };

export function registerHistory(api: ScreenApi): void {
  api.get('/history', async (): Promise<HistoryDto> => emptyHistory);
}
