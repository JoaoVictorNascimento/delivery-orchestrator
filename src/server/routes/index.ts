/** Registers every screen route behind the access token. Changed once, by S7.0. */
import { registerHistory } from './history.js';
import { registerUsage } from './usage.js';
import { registerReport } from './report.js';
import { registerFindings } from './findings.js';
import { registerProjects } from './projects.js';
import { registerLearning } from './learning.js';
import type { ScreenApi } from './types.js';

export function registerScreens(api: ScreenApi): void {
  registerHistory(api);
  registerUsage(api);
  registerReport(api);
  registerFindings(api);
  registerProjects(api);
  registerLearning(api);
}
