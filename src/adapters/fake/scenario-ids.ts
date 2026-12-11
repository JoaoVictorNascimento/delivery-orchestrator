/** Separate from the scenarios themselves, so that the web client can import it. */
export const SCENARIO_IDS = ['feedback', 'repeated-findings', 'silent-reviewer', 'blocked-checks'] as const;
export type ScenarioId = (typeof SCENARIO_IDS)[number];
