/**
 * How the adapter starts Git: an absolute binary, an allow-list environment and
 * overrides that stop repository configuration from running code.
 */
import { spawn } from 'node:child_process';
import { accessSync, constants, realpathSync, statSync } from 'node:fs';
import { delimiter, isAbsolute, join, sep } from 'node:path';

export type Env = Readonly<Record<string, string | undefined>>;

/** Everything else, including every GIT_* variable, is dropped. */
const PASSED = ['PATH', 'HOME', 'XDG_CONFIG_HOME', 'TMPDIR'] as const;

export const pick = (env: Env, names: readonly string[]): Record<string, string> =>
  Object.fromEntries(names.flatMap((name) => (env[name] === undefined ? [] : [[name, env[name]]])));

export const isInside = (path: string, directory: string): boolean =>
  path === directory || path.startsWith(directory.endsWith(sep) ? directory : directory + sep);

/** Drops relative entries and entries inside the repository, which could plant tools. */
export function safePath(path: string | undefined, root: string): string {
  return (path ?? '')
    .split(delimiter)
    .filter((entry) => {
      if (!isAbsolute(entry)) return false;
      try {
        return !isInside(realpathSync(entry), root);
      } catch {
        return false;
      }
    })
    .join(delimiter);
}

export function findGit(path: string): string {
  for (const directory of path.split(delimiter)) {
    const candidate = join(directory, 'git');
    try {
      accessSync(candidate, constants.X_OK);
      if (statSync(candidate).isFile()) return candidate;
    } catch {
      // keep looking
    }
  }
  throw new Error('git was not found in PATH');
}

const OVERRIDES = [
  'core.hooksPath=/dev/null',
  'core.fsmonitor=false',
  'core.splitIndex=false',
  'commit.gpgSign=false',
  'diff.ignoreSubmodules=all',
  'protocol.allow=never',
  'gc.auto=0',
].flatMap((setting) => ['-c', setting]);

/** A Git command that blocks (a FIFO as an ignore file, say) must not hold the writer lock forever. */
const GIT_TIMEOUT_MS = 5 * 60 * 1000;

export interface GitResult {
  readonly code: number;
  readonly stdout: string;
  readonly stderr: string;
}

export class GitRunner {
  readonly #binary: string;
  readonly #env: Record<string, string>;
  readonly #cwd: string;

  constructor(env: Env, root: string) {
    this.#cwd = root;
    const path = safePath(env['PATH'], root);
    this.#binary = findGit(path);
    this.#env = { ...pick(env, PASSED), PATH: path, LC_ALL: 'C', GIT_TERMINAL_PROMPT: '0' };
  }

  /** Runs Git isolated from system and global configuration. */
  run(args: readonly string[], options: { env?: Record<string, string>; input?: string } = {}): Promise<GitResult> {
    return this.#spawn([...OVERRIDES, ...args], options.input, {
      ...this.#env,
      GIT_CONFIG_NOSYSTEM: '1',
      GIT_CONFIG_GLOBAL: '/dev/null',
      GIT_ATTR_NOSYSTEM: '1',
      GIT_NO_REPLACE_OBJECTS: '1',
      GIT_NO_LAZY_FETCH: '1',
      GIT_OPTIONAL_LOCKS: '0',
      ...options.env,
    });
  }

  /** Reads one value from the developer's own configuration. Reading runs no code. */
  async userConfig(gitDir: string, key: string, type: 'path' | 'no-type' = 'no-type'): Promise<string | undefined> {
    const flags = type === 'path' ? ['--type=path'] : [];
    const result = await this.#spawn([`--git-dir=${gitDir}`, 'config', ...flags, '--get', key], undefined, this.#env);
    if (result.code === 0) return result.stdout.replace(/\n$/, '');
    if (result.code === 1) return undefined; // the key is not set
    // Treating a broken configuration as unset would drop the developer's ignore rules.
    throw new Error(`cannot read the Git configuration (${key}): ${result.stderr.trim()}`);
  }

  #spawn(args: readonly string[], input: string | undefined, env: Record<string, string>): Promise<GitResult> {
    return new Promise((resolve, reject) => {
      const child = spawn(this.#binary, args, {
        env,
        cwd: this.#cwd,
        stdio: ['pipe', 'pipe', 'pipe'],
        timeout: GIT_TIMEOUT_MS,
        killSignal: 'SIGKILL',
      });
      const out: Buffer[] = [];
      const err: Buffer[] = [];
      child.stdout.on('data', (chunk: Buffer) => out.push(chunk));
      child.stderr.on('data', (chunk: Buffer) => err.push(chunk));
      child.on('error', reject);
      child.stdin.on('error', () => {}); // the child may exit without reading it
      child.on('close', (code, signal) => {
        const stopped = signal ? `\ngit was stopped by ${signal} (time limit ${GIT_TIMEOUT_MS} ms)` : '';
        const stderr = Buffer.concat(err).toString() + stopped;
        resolve({ code: code ?? -1, stdout: Buffer.concat(out).toString(), stderr });
      });
      child.stdin.end(input ?? '');
    });
  }
}
