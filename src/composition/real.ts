/**
 * The composition root of a real delivery (S6.5): the only place that builds the
 * real Git, GitLab and agent adapters together. Every safety gate of those
 * adapters stays where it is; this module adds the checks that only exist when
 * they meet (docs/security/S65_THREAT_MODEL.md).
 */
import { existsSync, realpathSync } from 'node:fs';
import { dirname, join, sep } from 'node:path';
import { contained } from '../adapters/agent/contained.js';
import { sandboxAvailable } from '../adapters/agent/sandbox.js';
import { CREDENTIAL_LIKE } from '../adapters/env-names.js';
import { GitRepository } from '../adapters/git/repository.js';
import { createLab, readToken, type TokenSource } from '../adapters/gitlab/index.js';
import { pin } from '../adapters/gitlab/config.js';
import type { Ports } from '../application/ports.js';
import { Delivery } from '../application/orchestrator.js';
import { newRealId } from '../server/control-center.js';
import { type RealConfig, RealConfigRefused } from './config.js';

export interface Composition {
  readonly projectId: string;
  readonly dataDir: string;
  /** False only when the configuration accepted running without operating-system containment. */
  readonly contained: boolean;
  readonly ports: Omit<Ports, 'store' | 'now'>;
  /** Things the person should know before relying on this run. */
  readonly warnings: readonly string[];
}

export interface ComposeOptions {
  /** Environment to read the token variable, PATH, LANG and Git's allowed variables from. Defaults to the process. */
  readonly env?: Readonly<Record<string, string | undefined>>;
  /** Further loopback ports the agent and checks must not reach, such as the control center's. */
  readonly deniedLocalPorts?: readonly number[];
  readonly checkOutput?: 'ignore' | 'inherit';
  /** Waiting for GitLab to process a push (tests shorten it). */
  readonly processing?: { readonly attempts: number; readonly delayMs: number };
  readonly sleep?: (ms: number) => Promise<void>;
  /** Overrides the platform answer; for tests of the refusal only. */
  readonly sandboxAvailable?: boolean;
}

const inside = (path: string, directory: string) => path === directory || path.startsWith(directory + sep);

/** The real path of something that may not exist yet: its deepest existing ancestor, resolved, plus the rest. */
function resolveFuture(path: string): string {
  const rest: string[] = [];
  let current = path;
  while (!existsSync(current)) {
    const parent = dirname(current);
    if (parent === current) break;
    rest.unshift(current.slice(parent.length + 1));
    current = parent;
  }
  return join(realpathSync.native(current), ...rest);
}

function refuseInside(name: string, path: string, forbidden: readonly string[]): void {
  const real = resolveFuture(path);
  if (forbidden.some((directory) => inside(real, directory))) throw new RealConfigRefused(`${name} must be outside the working copy`);
}

function refuseNested(names: readonly [string, string][]): void {
  const real = names.map(([name, path]) => [name, resolveFuture(path)] as const);
  for (const [a, pa] of real) {
    for (const [b, pb] of real) {
      if (a !== b && inside(pa, pb)) throw new RealConfigRefused(`${a} must not be inside or equal to ${b}`);
    }
  }
}

export async function composeReal(config: RealConfig, configFile: string, options: ComposeOptions = {}): Promise<Composition> {
  if (config.enableRealAgent !== true) throw new RealConfigRefused('the real agent is not enabled; nothing was started');
  const env = options.env ?? process.env;
  const warnings: string[] = [];

  // Another process of the same user, a check included, can read this process's whole environment.
  const exposed = Object.keys(env).filter((name) => env[name] !== undefined && CREDENTIAL_LIKE.test(name)).sort();
  if (exposed.length > 0) {
    warnings.push(
      `credential-like variables are set in this process's environment (${exposed.join(', ')}); a required check can read the whole environment of this process. ` +
        'Start the command with a minimal one, for example: env -i PATH="$PATH" HOME="$HOME" node dist/cli/real.js ...',
    );
  }

  // 0. The host is pinned before anything is created or read: a refusal here leaves no trace.
  pin(config.gitlab);

  // 1. Which repository: the canonical identity, and the configured path must be its top level.
  if (!existsSync(config.repository.path)) throw new RealConfigRefused('repository.path does not exist');
  const identity = await GitRepository.identify(config.repository.path, env);
  if (realpathSync.native(config.repository.path) !== identity.root) {
    throw new RealConfigRefused('repository.path must be the top level of the working copy');
  }

  // 2. Every path the orchestrator or the credentials live in is outside the working copy and the Git directory.
  const repositoryDirectories = [identity.root, identity.gitCommonDir];
  const tokenFile = 'file' in config.token ? config.token.file : undefined;
  const paths: [string, string][] = [
    ['dataDir', config.dataDir],
    ['agent.home', config.agent.home],
    ['agent.runsDirectory', config.agent.runsDirectory],
    ['agent.binary', config.agent.binary],
    ['the configuration file', configFile],
    ...(tokenFile ? ([['token.file', tokenFile]] as [string, string][]) : []),
  ];
  for (const [name, path] of paths) refuseInside(name, path, repositoryDirectories);
  refuseNested([
    ['dataDir', config.dataDir],
    ['agent.home', config.agent.home],
    ['agent.runsDirectory', config.agent.runsDirectory],
  ]);

  // 3. The token. A file is hidden from the agent and the checks, since reading is otherwise allowed.
  //    An environment variable cannot be hidden: another process of the same user can read it
  //    (sysctl KERN_PROCARGS2 on macOS, /proc/<pid>/environ on Linux), and a check runs arbitrary programs.
  const sandbox = options.sandboxAvailable ?? sandboxAvailable();
  const tokenSource: TokenSource = tokenFile ? { kind: 'file', path: tokenFile } : { kind: 'env', name: (config.token as { env: string }).env, env };
  if ('env' in config.token) {
    if (sandbox) {
      throw new RealConfigRefused(
        `token.env is refused while the sandbox is in use: the token in ${config.token.env} is readable from the environment of this process by the agent's checks. Use token.file (mode 0600)`,
      );
    }
    warnings.push(`the token is read from ${config.token.env}; any process of the same user can read it. Prefer a 0600 token file`);
  }
  readToken(tokenSource); // an unreadable or unsafe token source refuses now, before anything is created

  // 3b. The configuration and the token file are not in the repository (Git's own identity: links, moved worktrees).
  const probe = new GitRepository({ ...identity, checks: config.repository.checks, env });
  if (await probe.contains(configFile)) throw new RealConfigRefused('the configuration file must be outside the repository');
  if (tokenFile && (await probe.contains(tokenFile))) throw new RealConfigRefused('token.file must be outside the repository');

  // 4. Containment of the agent and of the checks that run its code. Refuses without a sandbox unless accepted.
  if (!sandbox && !config.allowUncontained) {
    throw new RealConfigRefused(
      'no operating-system sandbox here: the agent and the checks could write the delivery database. Set allowUncontained only if that is acceptable',
    );
  }
  const composed = contained({
    provider: config.agent.provider,
    binary: config.agent.binary,
    root: identity.root,
    runsDirectory: config.agent.runsDirectory,
    home: config.agent.home,
    env,
    ...(config.agent.passEnv ? { passEnv: config.agent.passEnv } : {}),
    ...(config.agent.model ? { model: config.agent.model } : {}),
    dataDirectory: config.dataDir,
    checks: config.repository.checks,
    deniedLocalPorts: [...(config.deniedLocalPorts ?? []), ...(options.deniedLocalPorts ?? [])],
    ...(config.allowUncontained === undefined ? {} : { allowUncontained: config.allowUncontained }),
    hiddenPaths: [...(tokenFile ? [tokenFile] : []), configFile],
  });
  // Defense in depth: whatever contained() returned, an adapter without containment is never composed silently.
  if (!composed.contained) {
    if (!config.allowUncontained) throw new RealConfigRefused('an uncontained agent was composed without allowUncontained; refusing');
    warnings.push('running WITHOUT operating-system containment: the agent and the checks can write the delivery database, approve and read your credentials');
  } else if (composed.checks.some((check) => check.launch === undefined)) {
    throw new RealConfigRefused('a check is not contained although containment is available; refusing');
  }

  // 5. GitLab and the Git remote come from one pinned configuration, so they can only reach the same host.
  const { gitlab, remote } = createLab(config.gitlab, tokenSource, {
    ...(options.processing ? { processing: options.processing } : {}),
    ...(options.sleep ? { sleep: options.sleep } : {}),
  });
  const repository = new GitRepository({
    ...identity,
    checks: composed.checks,
    remote,
    env,
    checkOutput: options.checkOutput ?? 'ignore',
  });

  return {
    projectId: config.gitlab.project,
    dataDir: config.dataDir,
    contained: composed.contained,
    ports: { repository, agent: composed.agent, gitlab },
    warnings,
  };
}

/** Opens a new delivery on the composition. Opening has no effects; the caller starts it. */
export function openRealDelivery(composition: Composition, store: Ports['store'], id: string = newRealId()): Delivery {
  return new Delivery(id, composition.projectId, { ...composition.ports, store, now: Date.now });
}
