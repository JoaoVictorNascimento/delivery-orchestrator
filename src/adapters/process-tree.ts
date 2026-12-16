/**
 * Stopping the processes a child leaves behind, shared by the agent supervisor
 * and the check runner. This is best effort, not containment: a process that
 * leaves its group and drops the marker from its environment is not found.
 */
import { execFileSync } from 'node:child_process';
import { readdirSync, readFileSync } from 'node:fs';

/** Set in the environment of every supervised child, so that escaped descendants can be recognised. */
export const MARKER = 'DELIVERY_CHILD_MARKER';

/** A group id of 0 or 1, or a negative one, would signal more than one run's group. */
const valid = (pgid: number) => Number.isInteger(pgid) && pgid > 1;

export const groupAlive = (pgid: number): boolean => {
  if (!valid(pgid)) return false;
  try {
    process.kill(-pgid, 0);
    return true;
  } catch (error) {
    return (error as NodeJS.ErrnoException).code === 'EPERM';
  }
};

export const signalGroup = (pgid: number, signal: NodeJS.Signals): void => {
  if (!valid(pgid)) return;
  try {
    process.kill(-pgid, signal);
  } catch {
    // already gone
  }
};

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/** True once no process of the group is left. */
export async function reapGroup(pgid: number): Promise<boolean> {
  for (let attempt = 0; attempt < 200; attempt += 1) {
    if (!groupAlive(pgid)) return true;
    signalGroup(pgid, 'SIGKILL');
    await sleep(10);
  }
  return !groupAlive(pgid);
}

function marked(marker: string): number[] {
  const wanted = `${MARKER}=${marker}`;
  try {
    if (process.platform === 'linux') {
      return readdirSync('/proc')
        .filter((name) => /^\d+$/.test(name))
        .filter((name) => {
          try {
            return readFileSync(`/proc/${name}/environ`, 'latin1').split('\0').includes(wanted);
          } catch {
            return false;
          }
        })
        .map(Number);
    }
    const output = execFileSync('/bin/ps', ['eww', '-axo', 'pid=,command='], {
      encoding: 'latin1',
      maxBuffer: 1 << 26,
      stdio: ['ignore', 'pipe', 'ignore'],
    });
    return output
      .split('\n')
      .filter((line) => line.split(' ').includes(wanted))
      .map((line) => Number.parseInt(line, 10));
  } catch {
    return [];
  }
}

/** Kills processes that left their group (setsid) but still carry the marker. */
export function killMarked(marker: string): void {
  if (!/^[0-9a-f]{16,}$/.test(marker)) return;
  for (let pass = 0; pass < 3; pass += 1) {
    const found = marked(marker).filter((pid) => valid(pid) && pid !== process.pid);
    if (found.length === 0) return;
    for (const pid of found) {
      try {
        process.kill(pid, 'SIGKILL');
      } catch {
        // already gone
      }
    }
  }
}

const live = new Set<number>();
const SIGNALS = ['SIGINT', 'SIGTERM', 'SIGHUP'] as const;
const killLive = () => live.forEach((pgid) => signalGroup(pgid, 'SIGKILL'));
function onSignal(signal: NodeJS.Signals): void {
  killLive();
  // Listening replaced the default action. With nobody else listening, restore it.
  if (process.listenerCount(signal) === 1) {
    process.removeListener(signal, onSignal);
    process.kill(process.pid, signal);
  }
}
process.on('exit', killLive);

/** While a group is tracked, exit and SIGINT, SIGTERM and SIGHUP of this process kill it. */
export function track(pgid: number): void {
  // Prepended, so that other listeners (even `once` ones) are still counted when this one runs.
  if (live.size === 0) for (const signal of SIGNALS) process.prependListener(signal, onSignal);
  live.add(pgid);
}

export function untrack(pgid: number): void {
  live.delete(pgid);
  if (live.size === 0) for (const signal of SIGNALS) process.removeListener(signal, onSignal);
}
