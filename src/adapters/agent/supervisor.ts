/**
 * Runs one child process under supervision: its own process group, a time limit,
 * an output limit, a watchdog that outlives the orchestrator, and a run record
 * on disk so that a restarted orchestrator can find and stop a run still in
 * flight. See docs/security/S6_THREAT_MODEL.md. This is supervision, not a sandbox.
 */
import { execFileSync, spawn } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { chmodSync, mkdirSync, readdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { uptime } from 'node:os';
import { join } from 'node:path';
import { groupAlive, killMarked, MARKER, reapGroup, signalGroup, track, untrack } from '../process-tree.js';

export type RunState = 'running' | 'finished' | 'killed-after-restart' | 'gone-after-restart';

/** What survives a crash of the orchestrator. Contains no secret. */
export interface RunRecord {
  readonly runId: string;
  readonly label: string;
  readonly root: string;
  readonly pid: number;
  /** The leader's start time as the system reports it; guards against a reused pid. */
  readonly identity: string;
  /** Carried in the environment of the run, to find descendants that left the group. */
  readonly marker: string;
  readonly startedAt: number;
  readonly state: RunState;
}

export class RunFailure extends Error {
  constructor(
    readonly reason: 'timeout' | 'output-limit' | 'exit' | 'start',
    message: string,
  ) {
    super(message);
  }
}

export interface RunSpec {
  readonly binary: string;
  readonly args: readonly string[];
  readonly cwd: string;
  /** The complete environment of the child; nothing is inherited. */
  readonly env: Readonly<Record<string, string>>;
  readonly label: string;
  readonly root: string;
  readonly timeoutMs: number;
  /** Applies to standard output and to standard error, each. */
  readonly maxOutputBytes: number;
  /** Time between SIGTERM and SIGKILL on a timeout. */
  readonly graceMs?: number;
  /** How often the watchdog checks that the orchestrator still lives. */
  readonly watchdogSeconds?: number;
}

export interface RunResult {
  readonly code: number;
  readonly stdout: string;
  readonly stderr: string;
}

/** How long output may still arrive after the group is gone. */
const DRAIN_MS = 2000;

/** The start time of a process, or '' if it does not exist. */
export function processIdentity(pid: number): string {
  try {
    return execFileSync('/bin/ps', ['-o', 'lstart=', '-p', String(pid)], {
      encoding: 'utf8',
      env: { LC_ALL: 'C' },
      stdio: ['ignore', 'pipe', 'ignore'],
    }).trim();
  } catch {
    return '';
  }
}

/**
 * Kills the group once the orchestrator is gone. "Gone" means that no process
 * with its pid and start time exists, so a reused pid does not keep it waiting.
 * It has its own group, so a group kill does not reach it.
 */
const WATCHDOG =
  'while kill -s 0 -- "-$2" 2>/dev/null; do ' +
  'now=$(/bin/ps -o lstart= -p "$1" | /usr/bin/sed "s/^ *//;s/ *$//"); ' +
  '[ "$now" = "$4" ] || { kill -s KILL -- "-$2" 2>/dev/null; break; }; ' +
  'sleep "$3"; done';

export function startWatchdog(owner: { pid: number; identity: string }, pgid: number, seconds: number) {
  const args = ['-c', WATCHDOG, 'sh', String(owner.pid), String(pgid), String(seconds), owner.identity];
  const watchdog = spawn('/bin/sh', args, { detached: true, stdio: 'ignore', env: { LC_ALL: 'C' } });
  watchdog.unref();
  watchdog.on('error', () => {});
  return watchdog;
}

export class RunRegistry {
  constructor(readonly directory: string) {
    mkdirSync(directory, { recursive: true, mode: 0o700 });
    chmodSync(directory, 0o700);
  }

  write(record: RunRecord): void {
    const file = join(this.directory, `${record.runId}.json`);
    const temporary = `${file}.${randomBytes(4).toString('hex')}.tmp`;
    writeFileSync(temporary, JSON.stringify(record), { mode: 0o600 });
    renameSync(temporary, file);
  }

  list(): RunRecord[] {
    const records: RunRecord[] = [];
    for (const name of readdirSync(this.directory)) {
      if (!/^[0-9a-f]{16}\.json$/.test(name)) continue;
      try {
        const record = JSON.parse(readFileSync(join(this.directory, name), 'utf8')) as RunRecord;
        if (typeof record.pid === 'number' && Number.isInteger(record.pid) && record.pid > 1) records.push(record);
      } catch {
        // a damaged record names no process
      }
    }
    return records;
  }

  /** Runs recorded as still going, whether or not the process exists. */
  unfinished(): RunRecord[] {
    return this.list().filter((record) => record.state === 'running');
  }

  /**
   * Stops every run that an earlier orchestrator left in flight. A process is
   * killed only if it still has the start time that was recorded.
   */
  async recover(): Promise<RunRecord[]> {
    const handled: RunRecord[] = [];
    for (const record of this.unfinished()) {
      // Process ids start again after a reboot, so an older record names nothing now.
      const sameBoot = record.startedAt > Date.now() - uptime() * 1000 - 60_000;
      // While a group exists its id is not given to a new process, so a group
      // whose leader has exited is still this run's group.
      const leader = processIdentity(record.pid);
      const alive = sameBoot && groupAlive(record.pid) && (leader === '' || leader === record.identity);
      if (alive && !(await reapGroup(record.pid))) {
        throw new RunFailure('start', `run ${record.runId} could not be stopped; its process group is still alive`);
      }
      if (sameBoot && typeof record.marker === 'string') killMarked(record.marker);
      const updated: RunRecord = { ...record, state: alive ? 'killed-after-restart' : 'gone-after-restart' };
      this.write(updated);
      handled.push(updated);
    }
    return handled;
  }
}

/** Runs the child to its end. The run record is durable before this returns or throws. */
export async function supervise(spec: RunSpec, registry: RunRegistry): Promise<RunResult> {
  const { graceMs = 2000, watchdogSeconds = 1 } = spec;
  const marker = randomBytes(8).toString('hex');
  const child = spawn(spec.binary, [...spec.args], {
    cwd: spec.cwd,
    env: { ...spec.env, [MARKER]: marker },
    detached: true, // its own process group
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  const pid = child.pid;
  let startError = '';
  child.on('error', (error) => (startError = error.message));
  if (pid === undefined) {
    await new Promise((resolve) => setImmediate(resolve)); // the error is delivered asynchronously
    throw new RunFailure('start', `the agent could not be started: ${startError || 'unknown error'}`);
  }
  track(pid);
  const record: RunRecord = {
    runId: randomBytes(8).toString('hex'),
    label: spec.label,
    root: spec.root,
    pid,
    identity: processIdentity(pid),
    marker,
    startedAt: Date.now(),
    state: 'running',
  };
  const watchdog = startWatchdog({ pid: process.pid, identity: processIdentity(process.pid) }, pid, watchdogSeconds);
  try {
    registry.write(record);
  } catch (error) {
    signalGroup(pid, 'SIGKILL');
    untrack(pid);
    throw error;
  }

  const chunks: { out: Buffer[]; err: Buffer[] } = { out: [], err: [] };
  const size = { out: 0, err: 0 };
  let reason: 'timeout' | 'output-limit' | undefined;
  const stop = (why: 'timeout' | 'output-limit', graceful: boolean) => {
    reason ??= why;
    signalGroup(pid, graceful ? 'SIGTERM' : 'SIGKILL');
    if (graceful) setTimeout(() => signalGroup(pid, 'SIGKILL'), graceMs).unref();
  };
  const collect = (stream: 'out' | 'err') => (chunk: Buffer) => {
    size[stream] += chunk.length;
    if (size[stream] > spec.maxOutputBytes) return stop('output-limit', false);
    chunks[stream].push(chunk);
  };
  child.stdout.on('data', collect('out'));
  child.stderr.on('data', collect('err'));
  const timer = setTimeout(() => stop('timeout', true), spec.timeoutMs);

  const exited = new Promise<number>((resolve) => {
    child.once('error', () => resolve(-1));
    child.once('exit', (exit, signal) => resolve(exit ?? (signal ? -1 : 0)));
  });
  // "close" comes after "exit", once every holder of the output pipes is gone.
  const closed = new Promise<boolean>((resolve) => child.once('close', () => resolve(true)));
  const code = await exited;
  clearTimeout(timer);
  // Descendants that outlive the leader are stopped too, inside and outside the group.
  const clean = await reapGroup(pid);
  killMarked(marker);
  let drain: NodeJS.Timeout | undefined;
  const gaveUp = new Promise<boolean>((resolve) => (drain = setTimeout(resolve, DRAIN_MS, false)));
  const drained = await Promise.race([closed, gaveUp]);
  clearTimeout(drain);
  child.stdout.destroy();
  child.stderr.destroy();
  if (watchdog.pid) signalGroup(watchdog.pid, 'SIGKILL');
  untrack(pid);
  registry.write({ ...record, state: clean ? 'finished' : 'running' });
  if (!clean) throw new RunFailure('exit', 'processes of the agent could not be stopped');

  const stdout = Buffer.concat(chunks.out).toString('utf8');
  const stderr = Buffer.concat(chunks.err).toString('utf8');
  if (!drained && reason === undefined) {
    throw new RunFailure('exit', 'a process outside the group of the agent still holds its output');
  }
  if (reason === 'timeout') throw new RunFailure('timeout', `the agent did not finish within ${spec.timeoutMs} ms and was stopped`);
  if (reason === 'output-limit') {
    throw new RunFailure('output-limit', `the agent wrote more than ${spec.maxOutputBytes} bytes and was stopped`);
  }
  return { code, stdout, stderr };
}
