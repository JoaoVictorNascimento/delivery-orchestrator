/** Synthetic situations a person can drive from the control center (FR-26). */
import { REVIEW_WINDOW_MS } from '../../application/orchestrator.js';
import { type createFakeWorld, type EvidenceScript, passing, reviewFinding, silentReviewer } from './fakes.js';
import { SCENARIO_IDS, type ScenarioId } from './scenario-ids.js';

export { SCENARIO_IDS, type ScenarioId };

type World = ReturnType<typeof createFakeWorld>;

interface Scenario {
  readonly scripts: readonly EvidenceScript[];
  /** Applied before saved state is restored, so restored values win. */
  readonly prepare?: (world: World) => void;
  /** Synthetic time that passes before each poll of the merge request. */
  readonly elapsePerPoll?: number;
}

export const SCENARIOS: Record<ScenarioId, Scenario> = {
  feedback: { scripts: [reviewFinding, passing] },
  'repeated-findings': { scripts: [reviewFinding] },
  'silent-reviewer': { scripts: [silentReviewer], elapsePerPoll: REVIEW_WINDOW_MS / 3 },
  'blocked-checks': {
    scripts: [passing],
    prepare({ repository }) {
      repository.checksPass = false;
      const run = repository.runChecks.bind(repository);
      repository.runChecks = async () => {
        const result = await run();
        repository.checksPass = true; // the cause clears after it blocks once
        return result;
      };
    },
  },
};
