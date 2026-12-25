/** Learning screen: its DTO and its route. A stub until its slice replaces the handler; only this file changes then. */
import type { ScreenApi } from './types.js';

export interface LearningDto {
  /** False while the screen is a stub: the lists are empty because nothing is implemented, not because nothing happened. */
  readonly available: boolean;
  readonly suggestions: readonly { readonly id: string; readonly text: string }[];
}

export const emptyLearning: LearningDto = { available: false, suggestions: [] };

export function registerLearning(api: ScreenApi): void {
  api.get('/learning', async (): Promise<LearningDto> => emptyLearning);
}
