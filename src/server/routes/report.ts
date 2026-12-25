/** Report screen: its DTO and its route. A stub until its slice replaces the handler; only this file changes then. */
import type { ScreenApi } from './types.js';

export interface ReportDto {
  /** False while the screen is a stub: the lists are empty because nothing is implemented, not because nothing happened. */
  readonly available: boolean;
  readonly deliveryId: string | null;
  readonly sections: readonly { readonly title: string; readonly body: string }[];
}

export const emptyReport: ReportDto = { available: false, deliveryId: null,   sections: [] };

export function registerReport(api: ScreenApi): void {
  api.get('/report', async (): Promise<ReportDto> => emptyReport);
}
