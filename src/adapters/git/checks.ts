/**
 * Runs one configured check. It executes repository code and is not a sandbox
 * (docs/security/S4_THREAT_MODEL.md); it only limits environment and lifetime.
 */
import { spawn } from 'node:child_process';
import { type Env, pick, safePath } from './process.js';

export interface Check {
  readonly name: string;
  /** Program and arguments. There is no shell. */
  readonly command: readonly string[];
  readonly timeoutMs?: number;
  /** Extra environment variables to pass through. GIT_* names are refused. */
  readonly env?: readonly string[];
}

export const CHECK_TIMEOUT_MS = 10 * 60 * 1000;

const running = new Set<number>();
const killGroup = (pid: number, signal: NodeJS.Signals | 0): boolean => {
  try {
    process.kill(-pid, signal);
    return true;
  } catch {
    return false;
  }
};
process.on('exit', () => running.forEach((pid) => killGroup(pid, 'SIGKILL')));

/** True once no process of the group is left. */
async function reap(pid: number): Promise<boolean> {
  for (let attempt = 0; attempt < 200; attempt += 1) {
    if (!killGroup(pid, 'SIGKILL')) return true;
    await new Promise((resolve) => setTimeout(resolve, 10));
  }
  return false;
}

export function runCheck(
  check: Check,
  context: { root: string; home: string; env: Env; output: 'ignore' | 'inherit' },
): Promise<boolean> {
  const [program, ...args] = check.command;
  const env = {
    ...pick(context.env, ['TMPDIR', 'LANG']),
    PATH: safePath(context.env['PATH'], context.root),
    HOME: context.home,
    ...pick(context.env, check.env ?? []),
  };
  return new Promise((resolve) => {
    const child = spawn(program!, args, {
      cwd: context.root,
      env,
      detached: true, // its own process group
      stdio: ['ignore', context.output, context.output],
    });
    const { pid } = child;
    if (pid !== undefined) running.add(pid);
    let timedOut = false;
    const timer = setTimeout(() => {
      timedOut = true;
      if (pid !== undefined) killGroup(pid, 'SIGKILL');
    }, check.timeoutMs ?? CHECK_TIMEOUT_MS);
    child.on('error', () => {
      clearTimeout(timer);
      resolve(false);
    });
    child.on('exit', async (code) => {
      clearTimeout(timer);
      const gone = await reap(pid!);
      running.delete(pid!);
      resolve(code === 0 && !timedOut && gone);
    });
  });
}
