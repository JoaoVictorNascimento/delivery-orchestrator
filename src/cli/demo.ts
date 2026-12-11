/** Synthetic delivery driven by human or scripted decisions (FR-26, AC-17). */
import { Delivery, REVIEW_WINDOW_MS } from '../application/orchestrator.js';
import { createFakeWorld, passing, reviewFinding, silentReviewer } from '../adapters/fake/fakes.js';

export const SCENARIOS = ['feedback', 'rejection', 'silent-reviewer'] as const;
export type Scenario = (typeof SCENARIOS)[number];

export interface Decider {
  target(options: readonly string[]): Promise<string>;
  validation(attempt: number): Promise<{ approve: true } | { approve: false; feedback: string }>;
}

export const scriptedDecider = (scenario: Scenario): Decider => ({
  async target() {
    return 'main';
  },
  async validation(attempt) {
    return scenario === 'rejection' && attempt === 1
      ? { approve: false, feedback: 'the manual test scenario still fails' }
      : { approve: true };
  },
});

export async function runDemo(scenario: Scenario, decider: Decider, print: (line: string) => void) {
  const world = createFakeWorld();
  world.gitlab.scripts = scenario === 'silent-reviewer' ? [silentReviewer] : [reviewFinding, passing];
  const delivery = new Delivery('DEMO-1', 'synthetic-project', world.ports);
  let printed = 0;
  let attempts = 0;
  const flush = () => {
    for (const event of delivery.view().events.slice(printed)) {
      print(`[SIMULATED] ${event.type}${event.detail ? `: ${event.detail}` : ''}`);
      printed += 1;
    }
  };

  await delivery.start();
  for (;;) {
    flush();
    const { state, pendingRequest } = delivery.view();
    if (state === 'AwaitingHuman' && pendingRequest?.kind === 'select-target') {
      const branch = await decider.target(pendingRequest.options);
      if (!pendingRequest.options.includes(branch)) {
        print(`[SIMULATED] "${branch}" is not one of: ${pendingRequest.options.join(', ')}`);
        continue;
      }
      await delivery.selectTarget(pendingRequest.id, branch);
    } else if (state === 'AwaitingHuman' && pendingRequest?.kind === 'validate-correction') {
      attempts += 1;
      const decision = await decider.validation(attempts);
      if (decision.approve) await delivery.approve(pendingRequest.id);
      else await delivery.reject(pendingRequest.id, decision.feedback);
    } else if (state === 'Monitoring') {
      world.clock.time += REVIEW_WINDOW_MS / 2;
      await delivery.observe();
    } else if (state === 'MergeReady') {
      await delivery.complete();
    } else {
      break;
    }
  }
  flush();
  const result = delivery.view();
  print(`[SIMULATED] Final state: ${result.state}. Nothing was merged and no remote system was contacted.`);
  return result;
}
