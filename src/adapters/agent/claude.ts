/**
 * AgentPort over the Claude Code CLI, run as a supervised child (S6). The
 * binary path is configuration; tests use a synthetic executable. Containment
 * and its limits: docs/security/S6_THREAT_MODEL.md.
 */
import { accessSync, constants, existsSync, mkdirSync, mkdtempSync, realpathSync, rmSync, statSync } from 'node:fs';
import { delimiter, isAbsolute, join, sep } from 'node:path';
import type { AgentExecution, AgentFix, AgentReview } from '../../application/ports.js';
import type { Finding } from '../../domain/readiness.js';
import { FORBIDDEN_ENV, RESERVED_ENV } from '../env-names.js';
import { parseClaudeUsage, parseFindings } from './answer.js';
import { AgentFailure } from './errors.js';
import { GitBaseline } from './guard.js';
import { fixPrompt, MAX_FINDINGS, MAX_SUMMARY, REVIEW_SCHEMA, reviewPrompt } from './prompt.js';
import type { SupervisedAgent } from './provider.js';
import { RunFailure, RunRegistry, type RunRecord, supervise } from './supervisor.js';

export type Env = Readonly<Record<string, string | undefined>>;

export interface ClaudeAgentOptions {
  /** Absolute path of the Claude Code executable, outside the working copy. */
  readonly binary: string;
  /** Canonical top level of the working copy; the agent's working directory. */
  readonly root: string;
  /** Where run records and per-run temporary directories live. Outside the working copy. */
  readonly runsDirectory: string;
  /**
   * HOME of the agent: a directory that holds only the agent's own login and
   * settings, not the developer's home. Outside the working copy.
   */
  readonly home: string;
  /** Environment to take PATH and LANG from. */
  readonly env?: Env;
  /** Extra variable names to pass, such as an API key meant for the agent. */
  readonly passEnv?: readonly string[];
  readonly model?: string;
  /** Wraps the command, for example in an operating-system sandbox. */
  readonly launch?: (binary: string, args: readonly string[]) => { binary: string; args: string[] };
  readonly reviewTimeoutMs?: number;
  readonly fixTimeoutMs?: number;
  readonly maxOutputBytes?: number;
  readonly watchdogSeconds?: number;
  readonly graceMs?: number;
}

export const REVIEW_TIMEOUT_MS = 10 * 60 * 1000;
export const FIX_TIMEOUT_MS = 30 * 60 * 1000;
export const MAX_OUTPUT_BYTES = 1024 * 1024;
export { AgentFailure, MAX_FINDINGS, MAX_SUMMARY, parseFindings };

const READ_TOOLS = 'Read,Grep,Glob';
const FIX_TOOLS = 'Read,Grep,Glob,Edit,Write';
const DENIED_TOOLS = 'Bash,WebFetch,WebSearch,Task,NotebookEdit';

/** The only directory under the runs directory that an agent is meant to write to. */
export const temporaryDirectory = (runsDirectory: string): string => join(runsDirectory, 'tmp');

const inside = (path: string, directory: string) => path === directory || path.startsWith(directory + sep);
const clean = (value: string, max: number) => [...value].filter((c) => c === '\n' || c >= ' ').join('').slice(0, max);

export class ClaudeCodeAgent implements SupervisedAgent {
  readonly provider = 'claude';
  readonly #o: Required<Pick<ClaudeAgentOptions, 'reviewTimeoutMs' | 'fixTimeoutMs' | 'maxOutputBytes' | 'watchdogSeconds' | 'graceMs'>> &
    ClaudeAgentOptions;
  readonly #registry: RunRegistry;
  readonly #baseline: GitBaseline;
  readonly #baseEnv: Record<string, string>;
  #queue: Promise<unknown> = Promise.resolve();

  constructor(options: ClaudeAgentOptions) {
    const root = realpathSync.native(options.root);
    for (const [name, path] of [['binary', options.binary], ['runs directory', options.runsDirectory], ['home', options.home]] as const) {
      if (!isAbsolute(path)) throw new Error(`the ${name} must be an absolute path`);
    }
    mkdirSync(options.runsDirectory, { recursive: true, mode: 0o700 });
    mkdirSync(options.home, { recursive: true, mode: 0o700 });
    const real = (path: string) => realpathSync.native(path);
    if (inside(real(options.binary), root)) throw new Error('the agent executable must be outside the working copy');
    if (inside(real(options.runsDirectory), root) || inside(real(options.home), root)) {
      throw new Error('the runs directory and the agent home must be outside the working copy');
    }
    accessSync(options.binary, constants.X_OK);
    if (!statSync(options.binary).isFile()) throw new Error('the agent executable is not a file');
    for (const name of options.passEnv ?? []) {
      if (!/^[A-Z_][A-Z0-9_]*$/.test(name) || RESERVED_ENV.test(name) || (FORBIDDEN_ENV.test(name) && name !== 'ANTHROPIC_API_KEY')) {
        throw new Error(`environment variable ${name} cannot be passed to the agent`);
      }
    }
    const source = options.env ?? process.env;
    // Relative PATH entries and entries inside the working copy could plant tools.
    const path = (source['PATH'] ?? '')
      .split(delimiter)
      .filter((entry) => isAbsolute(entry) && existsSync(entry) && !inside(realpathSync.native(entry), root))
      .join(delimiter);
    this.#baseEnv = {
      PATH: path,
      HOME: real(options.home),
      ...(source['LANG'] === undefined ? {} : { LANG: source['LANG'] }),
      ...Object.fromEntries((options.passEnv ?? []).flatMap((name) => (source[name] === undefined ? [] : [[name, source[name]!]]))),
    };
    this.#o = {
      reviewTimeoutMs: REVIEW_TIMEOUT_MS,
      fixTimeoutMs: FIX_TIMEOUT_MS,
      maxOutputBytes: MAX_OUTPUT_BYTES,
      watchdogSeconds: 1,
      graceMs: 2000,
      ...options,
      root,
    };
    // Records are written by the orchestrator only; a sandboxed agent may write to `temporary` and nowhere else here.
    this.#registry = new RunRegistry(join(options.runsDirectory, 'records'));
    mkdirSync(temporaryDirectory(options.runsDirectory), { recursive: true, mode: 0o700 });
    this.#baseline = new GitBaseline(this.#registry.directory, root);
  }

  /** Runs still recorded as in flight, for reconciliation. Stopping them is `recover`. */
  inFlight(): RunRecord[] {
    return this.#registry.unfinished();
  }

  /** Stops runs left by an earlier orchestrator. Called before every run. */
  recover(): Promise<RunRecord[]> {
    return this.#registry.recover();
  }

  verifyIntegrity(): Promise<void> {
    return this.#serial(async () => this.#baseline.check());
  }

  review(): Promise<AgentReview> {
    return this.#serial(async () => {
      const { stdout, execution } = await this.#run('review', this.#args(READ_TOOLS, 'default', reviewPrompt()), this.#o.reviewTimeoutMs);
      try {
        return { findings: parseFindings(stdout), execution };
      } catch (error) {
        if (error instanceof AgentFailure) error.execution = { ...execution, outcome: 'failed' };
        throw error;
      }
    });
  }

  fix(findings: readonly Finding[], feedback?: string): Promise<AgentFix> {
    return this.#serial(async () => {
      const { execution } = await this.#run('fix', this.#args(FIX_TOOLS, 'acceptEdits', fixPrompt(findings, feedback)), this.#o.fixTimeoutMs);
      return { execution };
    });
  }

  /** One run at a time: two agents on one working copy would race. */
  #serial<T>(task: () => Promise<T>): Promise<T> {
    const next = this.#queue.then(async () => {
      await this.recover();
      return task();
    });
    this.#queue = next.catch(() => undefined);
    return next;
  }

  #args(tools: string, mode: string, prompt: string): string[] {
    return [
      '-p',
      '--output-format', 'json',
      '--tools', tools,
      '--disallowedTools', DENIED_TOOLS,
      '--permission-mode', mode,
      // Settings and hooks that come with the repository are not trusted; MCP servers are not wanted.
      '--setting-sources', 'user',
      '--strict-mcp-config',
      ...(tools === READ_TOOLS ? ['--json-schema', JSON.stringify(REVIEW_SCHEMA)] : []),
      ...(this.#o.model === undefined ? [] : ['--model', this.#o.model]),
      '--',
      prompt,
    ];
  }

  async #run(label: 'review' | 'fix', args: string[], timeoutMs: number): Promise<{ stdout: string; execution: AgentExecution }> {
    const { root } = this.#o;
    const startedAt = Date.now();
    const measured = (outcome: AgentExecution['outcome'], stdout: string): AgentExecution => {
      const finishedAt = Date.now();
      const { model, rawUsage, usage } = parseClaudeUsage(stdout);
      return { provider: this.provider, version: null, model: model ?? this.#o.model ?? null, startedAt, finishedAt, durationMs: finishedAt - startedAt, outcome, rawUsage, usage };
    };
    this.#baseline.begin(); // durable before the agent can act
    const temporary = mkdtempSync(join(temporaryDirectory(this.#o.runsDirectory), 'run-'));
    const launch = (this.#o.launch ?? ((binary, rest) => ({ binary, args: [...rest] })))(this.#o.binary, args);
    try {
      let result;
      let stillRunning = false;
      try {
        result = await supervise(
          {
            binary: launch.binary,
            args: launch.args,
            cwd: root,
            env: { ...this.#baseEnv, TMPDIR: realpathSync.native(temporary) },
            label,
            root,
            timeoutMs,
            maxOutputBytes: this.#o.maxOutputBytes,
            watchdogSeconds: this.#o.watchdogSeconds,
            graceMs: this.#o.graceMs,
          },
          this.#registry,
        );
      } catch (error) {
        stillRunning = error instanceof RunFailure && error.reason === 'exit';
        throw error;
      } finally {
        // Compared however the run ended. While something may still run, the baseline is kept.
        if (!stillRunning) this.#baseline.check();
      }
      if (result.code !== 0) {
        const failure = new AgentFailure(`the agent exited with code ${result.code} during ${label}: ${clean(result.stderr, 300).trim()}`);
        failure.execution = measured('failed', result.stdout);
        throw failure;
      }
      return { stdout: result.stdout, execution: measured('completed', result.stdout) };
    } catch (error) {
      if (error instanceof RunFailure) {
        const failure = new AgentFailure(`${label}: ${error.message}`);
        failure.execution = measured('failed', '');
        throw failure;
      }
      throw error;
    } finally {
      rmSync(temporary, { recursive: true, force: true });
    }
  }
}
