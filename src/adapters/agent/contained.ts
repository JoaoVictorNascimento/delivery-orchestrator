/**
 * The composition that real use needs: the agent and the checks, which run code
 * the agent edited, under the same containment. Where no sandbox exists (any
 * system but macOS) it refuses unless that is accepted explicitly.
 */
import { mkdirSync, realpathSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, isAbsolute, sep } from 'node:path';
import type { Check } from '../git/checks.js';
import { temporaryDirectory } from './claude.js';
import { checkProvider, createAgent, type ProviderOptions, type SupervisedAgent } from './provider.js';
import { agentHomeProtection, developerSecrets, isLoginDirectory, sandboxAvailable, sandboxed, type SandboxPolicy } from './sandbox.js';

export interface ContainedOptions extends Omit<ProviderOptions, 'launch'> {
  /** The `agent.provider` key. Defaults to `claude`; anything unknown is refused. */
  readonly provider?: string;
  /** The orchestrator's data: database, delivery records. Outside the working copy. */
  readonly dataDirectory: string;
  readonly checks: readonly Check[];
  /** Ports the agent must not connect to, such as the control center's. */
  readonly deniedLocalPorts?: readonly number[];
  /** Run without operating-system containment where there is none. Off unless said. */
  readonly allowUncontained?: boolean;
  /** Home whose logins and browser sessions are hidden. */
  readonly developerHome?: string;
  /** Further existing paths that neither the agent nor a check may read or write, such as a token file. */
  readonly hiddenPaths?: readonly string[];
}

/** What of the binary's install the agent needs: its directory, or only the file when that directory is itself a login directory. */
function installed(home: string, binary: string): string {
  const real = realpathSync.native(binary);
  const directory = dirname(real);
  return isLoginDirectory(home, directory) ? real : directory;
}

export function contained(options: ContainedOptions): { agent: SupervisedAgent; checks: readonly Check[]; contained: boolean } {
  const { dataDirectory, checks, deniedLocalPorts = [], allowUncontained = false, developerHome = homedir(), hiddenPaths = [], provider = 'claude', ...agent } = options;
  checkProvider(provider);
  if (!isAbsolute(dataDirectory)) throw new Error('the data directory must be an absolute path');
  mkdirSync(dataDirectory, { recursive: true, mode: 0o700 });
  const root = realpathSync.native(agent.root);
  const data = realpathSync.native(dataDirectory);
  if (data === root || data.startsWith(root + sep)) throw new Error('the data directory must be outside the working copy');
  mkdirSync(temporaryDirectory(agent.runsDirectory), { recursive: true, mode: 0o700 });
  mkdirSync(agent.home, { recursive: true, mode: 0o700 });

  if (!sandboxAvailable()) {
    if (!allowUncontained) {
      throw new Error(
        'no operating-system sandbox here: the agent and the checks could write the delivery database. ' +
          'Set allowUncontained only if that is acceptable',
      );
    }
    return { agent: createAgent(provider, agent), checks, contained: false };
  }

  const always = [data, ...hiddenPaths.map((path) => realpathSync.native(path))];
  // The agent keeps only the path to its own binary, home and records inside a listed directory.
  const hidden = [...always, ...developerSecrets(developerHome, [root, agent.home, installed(developerHome, agent.binary), agent.runsDirectory])];
  // A check needs none of that: every login directory is hidden from it in full, whatever the agent was given.
  const checkHidden = [...always, ...developerSecrets(developerHome, [root])];
  const agentPolicy: SandboxPolicy = {
    root,
    writable: [agent.home, temporaryDirectory(agent.runsDirectory)],
    hidden,
    deniedLocalPorts,
    ...agentHomeProtection(agent.home),
  };
  return {
    agent: createAgent(provider, { ...agent, launch: sandboxed(agentPolicy) }),
    // The checks get neither the agent's login and records nor any network.
    checks: checks.map((check) => ({
      ...check,
      launch: (binary, args, context) =>
        sandboxed({
          root: context.root,
          writable: [context.home],
          hidden: [...checkHidden, realpathSync.native(agent.home), realpathSync.native(agent.runsDirectory)],
          network: 'none',
        })(binary, args),
    })),
    contained: true,
  };
}
