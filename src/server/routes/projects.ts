/** Projects screen: its DTO and its route. A stub until its slice replaces the handler; only this file changes then. */
import type { ScreenApi } from './types.js';

export interface ProjectsDto {
  /** False while the screen is a stub: the lists are empty because nothing is implemented, not because nothing happened. */
  readonly available: boolean;
  readonly projects: readonly { readonly id: string; readonly name: string }[];
}

export const emptyProjects: ProjectsDto = { available: false, projects: [] };

export function registerProjects(api: ScreenApi): void {
  api.get('/projects', async (): Promise<ProjectsDto> => emptyProjects);
}
