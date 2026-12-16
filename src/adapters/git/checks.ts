/**
 * Runs one configured check. It executes repository code and is not a sandbox
 * (docs/security/S4_THREAT_MODEL.md); it only limits environment and lifetime.
 */
import { spawn } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { killMarked, MARKER, reapGroup, signalGroup, track, untrack } from '../process-tree.js';
import { type Env, pick, safePath } from './process.js';

/** Wraps a command, for example in an operating-system sandbox. */
export type CheckLauncher = (
  binary: string,
  args: readonly string[],
  context: { root: string; home: string; tmp: string },
) => { binary: string; args: string[] };

export interface Check {
  readonly name: string;
  /** Program and arguments. There is no shell. */
  readonly command: readonly string[];
  readonly timeoutMs?: number;
  /** Extra environment variables to pass through. GIT_* names are refused. */
  readonly env?: readonly string[];
  /**
   * Containment, required when an agent edits the code a check runs (S6). It is
   * set by the composition, never by configuration read from a file.
   */
  readonly launch?: CheckLauncher;
}

export const CHECK_TIMEOUT_MS = 10 * 60 * 1000;

export function runCheck(
  check: Check,
  context: { root: string; home: string; env: Env; output: 'ignore' | 'inherit' },
): Promise<boolean> {
  const [program, ...args] = check.command;
  const marker = randomBytes(8).toString('hex');
  const env: Record<string, string> = {
    ...pick(context.env, ['TMPDIR', 'LANG']),
    PATH: safePath(context.env['PATH'], context.root),
    HOME: context.home,
    ...pick(context.env, check.env ?? []),
    [MARKER]: marker,
  };
  let command = { binary: program!, args };
  if (check.launch) {
    // A contained check may write to its throwaway home only, so its temporary files live there.
    const tmp = join(context.home, 'tmp');
    mkdirSync(tmp, { recursive: true });
    env['TMPDIR'] = tmp;
    command = check.launch(program!, args, { root: context.root, home: context.home, tmp });
  }
  return new Promise((resolve) => {
    const child = spawn(command.binary, command.args, {
      cwd: context.root,
      env,
      detached: true, // its own process group
      stdio: ['ignore', context.output, context.output],
    });
    const { pid } = child;
    if (pid !== undefined) track(pid);
    let timedOut = false;
    const timer = setTimeout(() => {
      timedOut = true;
      if (pid !== undefined) signalGroup(pid, 'SIGKILL');
    }, check.timeoutMs ?? CHECK_TIMEOUT_MS);
    child.on('error', () => {
      clearTimeout(timer);
      resolve(false);
    });
    child.on('exit', async (code) => {
      clearTimeout(timer);
      const gone = await reapGroup(pid!);
      killMarked(marker);
      untrack(pid!);
      resolve(code === 0 && !timedOut && gone);
    });
  });
}
