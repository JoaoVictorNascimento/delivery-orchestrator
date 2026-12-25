import type { AgentExecution } from '../../application/ports.js';

/** The agent changed something it must not, or did not behave. Nothing was approved or published. */
export class AgentFailure extends Error {
  /** What the run was, when it got far enough to be measured. */
  execution?: AgentExecution;
}
