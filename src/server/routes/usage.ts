/** Usage screen: its DTO and its route. A stub until its slice replaces the handler; only this file changes then. */
import type { ScreenApi } from './types.js';

export interface UsageDto {
  /** False while the screen is a stub: the lists are empty because nothing is implemented, not because nothing happened. */
  readonly available: boolean;
  readonly runs: readonly { readonly deliveryId: string; readonly provider: string; readonly model: string | null; readonly durationMs: number; readonly inputTokens: number | null; readonly outputTokens: number | null; readonly costUsd: number | null }[];
}

export const emptyUsage: UsageDto = { available: false, runs: [] };

export function registerUsage(api: ScreenApi): void {
  api.get('/usage', async (): Promise<UsageDto> => emptyUsage);
}
