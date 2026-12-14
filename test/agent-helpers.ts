/** Shared setup for the S6 tests. Everything is disposable and synthetic. */
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { ClaudeCodeAgent, type ClaudeAgentOptions } from '../src/adapters/agent/claude.js';

export const FAKE_AGENT = resolve(dirname(fileURLToPath(import.meta.url)), 'agent-fixtures', 'fake-agent.mjs');

export type Action = Record<string, unknown> & { do: string };

export class Sandbox {
  readonly directory = realpathSync(mkdtempSync(join(tmpdir(), 'delivery-s6-')));
  readonly root = join(this.directory, 'repo');
  readonly runs = join(this.directory, 'runs');
  readonly home = join(this.directory, 'agent-home');
  readonly data = join(this.directory, 'data');
  readonly outside = join(this.directory, 'outside');
  #scenarios = 0;

  constructor() {
    for (const path of [this.root, this.runs, this.home, this.data, this.outside]) mkdirSync(path);
    const git = (...args: string[]) =>
      execFileSync('git', args, { cwd: this.root, env: { PATH: process.env['PATH']!, HOME: this.home, GIT_CONFIG_NOSYSTEM: '1' }, stdio: 'ignore' });
    git('init', '-q', '-b', 'feature/synthetic');
    git('config', 'user.name', 'Synthetic');
    git('config', 'user.email', 'synthetic@example.invalid');
    writeFileSync(join(this.root, 'app.txt'), 'one\n');
    git('add', '-A');
    git('commit', '-q', '-m', 'base');
    writeFileSync(join(this.root, 'app.txt'), 'two\n');
  }

  /** A launcher whose behaviour is the list of actions. The scenario file lives outside the repository. */
  scenario(actions: Action[], extra: Record<string, unknown> = {}): string {
    const file = join(this.directory, `scenario-${(this.#scenarios += 1)}.json`);
    writeFileSync(file, JSON.stringify({ actions, ...extra }));
    return file;
  }

  agent(actions: Action[], options: Partial<ClaudeAgentOptions> = {}, env: Record<string, string> = {}, extra: Record<string, unknown> = {}): ClaudeCodeAgent {
    const scenario = this.scenario(actions, extra);
    return new ClaudeCodeAgent({
      binary: FAKE_AGENT,
      root: this.root,
      runsDirectory: this.runs,
      home: this.home,
      passEnv: ['FAKE_AGENT_SCENARIO'],
      env: { PATH: process.env['PATH'], LANG: 'C', FAKE_AGENT_SCENARIO: scenario, ...env },
      watchdogSeconds: 0.2,
      graceMs: 200,
      ...options,
    });
  }

  read = (path: string) => readFileSync(path, 'utf8');
  exists = (path: string) => existsSync(path);
  dispose() {
    rmSync(this.directory, { recursive: true, force: true });
  }
}

export const alive = (pid: number): boolean => {
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
};

export async function until(condition: () => boolean, ms = 8000): Promise<void> {
  const end = Date.now() + ms;
  while (!condition()) {
    if (Date.now() > end) throw new Error('condition not reached in time');
    await new Promise((resolve) => setTimeout(resolve, 25));
  }
}
