/**
 * Keeps the synthetic Git, GitLab and agent state in a file, so that it survives
 * the orchestrator process like the real systems would.
 */
import { existsSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import type { createFakeWorld, EvidenceScript } from './fakes.js';

export const CRASH_POINTS = ['fix', 'commit', 'push', 'merge-request'] as const;
export type CrashPoint = (typeof CRASH_POINTS)[number];

type World = ReturnType<typeof createFakeWorld>;

/** The scenario a saved synthetic world belongs to, if the file exists. */
export function savedScenario(file: string): string | undefined {
  return existsSync(file) ? (JSON.parse(readFileSync(file, 'utf8')) as { scenario: string }).scenario : undefined;
}

/**
 * Restores `world` from `file` and writes it back after every call that changes
 * it. `afterEffect` runs once an effect is saved but before anyone learns of it.
 */
export function persistWorld(
  world: World,
  file: string,
  scenario: string,
  scripts: readonly EvidenceScript[],
  afterEffect: (effect: CrashPoint) => void = () => {},
): void {
  const { clock, repository, agent, gitlab } = world;
  if (existsSync(file)) {
    const saved = JSON.parse(readFileSync(file, 'utf8'));
    if (saved.scenario !== scenario) throw new Error(`this data directory runs the ${saved.scenario} scenario`);
    clock.time = saved.time;
    Object.assign(repository, saved.repository);
    agent.fixes.push(...saved.fixes);
    gitlab.mergeRequestsCreated = saved.mergeRequestsCreated;
    gitlab.mergeRequest = saved.mergeRequest;
    gitlab.scripts = scripts.slice(-saved.scriptsLeft);
  } else {
    gitlab.scripts = [...scripts];
  }

  const write = () => {
    const state = {
      scenario,
      time: clock.time,
      repository: {
        content: repository.content,
        revision: repository.revision,
        branch: repository.branch,
        checksPass: repository.checksPass,
        pushed: repository.pushed,
        commits: repository.commits,
        remote: repository.remote,
      },
      fixes: agent.fixes,
      mergeRequestsCreated: gitlab.mergeRequestsCreated,
      mergeRequest: gitlab.mergeRequest,
      scriptsLeft: gitlab.scripts.length,
    };
    writeFileSync(`${file}.tmp`, JSON.stringify(state));
    renameSync(`${file}.tmp`, file);
  };

  const saving = <A extends unknown[], R>(call: (...args: A) => Promise<R>, effect?: CrashPoint) =>
    async (...args: A): Promise<R> => {
      const result = await call(...args);
      write();
      if (effect) afterEffect(effect);
      return result;
    };

  repository.runChecks = saving(repository.runChecks.bind(repository));
  agent.fix = saving(agent.fix.bind(agent), 'fix');
  repository.commit = saving(repository.commit.bind(repository), 'commit');
  repository.push = saving(repository.push.bind(repository), 'push');
  gitlab.createMergeRequest = saving(gitlab.createMergeRequest.bind(gitlab), 'merge-request');
  gitlab.getEvidence = saving(gitlab.getEvidence.bind(gitlab));
  write();
}
