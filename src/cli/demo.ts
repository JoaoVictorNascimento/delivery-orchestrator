/** Synthetic delivery driven by human or scripted decisions (FR-26, AC-17). */
import { Delivery, REVIEW_WINDOW_MS } from '../application/orchestrator.js';
import { createFakeWorld, passing, reviewFinding, silentReviewer } from '../adapters/fake/fakes.js';
import { type CrashPoint, persistWorld } from '../adapters/fake/persisted-world.js';
import type { DeliveryStore } from '../application/ports.js';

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

/** Makes the delivery and the synthetic world survive the process. */
export interface Durability {
  readonly store: DeliveryStore;
  readonly worldFile: string;
  readonly afterEffect?: (effect: CrashPoint) => void;
}

export async function runDemo(
  scenario: Scenario,
  decider: Decider,
  print: (line: string) => void,
  durability?: Durability,
) {
  const world = createFakeWorld(durability?.store);
  const scripts = scenario === 'silent-reviewer' ? [silentReviewer] : [reviewFinding, passing];
  if (durability) {
    persistWorld(world, durability.worldFile, scenario, scripts, durability.afterEffect);
  } else {
    world.gitlab.scripts = scripts;
  }
  const delivery = new Delivery('DEMO-1', 'synthetic-project', world.ports);
  const saved = delivery.view();
  let printed = saved.events.length;
  const flush = () => {
    for (const event of delivery.view().events.slice(printed)) {
      print(`[SIMULATED] ${event.type}${event.detail ? `: ${event.detail}` : ''}`);
      printed += 1;
    }
  };

  if (saved.state === 'Created') await delivery.start();
  else {
    print(`[SIMULATED] Found a saved delivery in state ${saved.state}`);
    if (saved.interrupted) await delivery.reconcile();
    else if (saved.state === 'Paused') await delivery.resume();
  }
  for (;;) {
    flush();
    const { state, pendingRequest, events } = delivery.view();
    if (state === 'AwaitingHuman' && pendingRequest?.kind === 'select-target') {
      const branch = await decider.target(pendingRequest.options);
      if (!pendingRequest.options.includes(branch)) {
        print(`[SIMULATED] "${branch}" is not one of: ${pendingRequest.options.join(', ')}`);
        continue;
      }
      await delivery.selectTarget(pendingRequest.id, branch);
    } else if (state === 'AwaitingHuman' && pendingRequest?.kind === 'validate-correction') {
      const rejections = events.filter((e) => e.type === 'FunctionalApprovalRejected').length;
      const decision = await decider.validation(rejections + 1);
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
  const { repository, gitlab } = world;
  print(
    `[SIMULATED] Synthetic effects: commits=${Object.keys(repository.commits).length} ` +
      `pushes=${repository.pushed.length} merge requests=${gitlab.mergeRequestsCreated}`,
  );
  print(`[SIMULATED] Final state: ${result.state}. Nothing was merged and no remote system was contacted.`);
  return result;
}
