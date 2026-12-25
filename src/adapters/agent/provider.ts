/**
 * Which agent provider runs, chosen by the `agent.provider` configuration key.
 * Only `claude` exists; the others are added by their own slices.
 */
import type { AgentPort } from '../../application/ports.js';
import { ClaudeCodeAgent, type ClaudeAgentOptions } from './claude.js';
import type { RunRecord } from './supervisor.js';

/** What the composition needs of any supervised agent, whatever the provider. */
export interface SupervisedAgent extends AgentPort {
  readonly provider: string;
  verifyIntegrity(): Promise<void>;
  /** Runs still recorded as in flight, for reconciliation. */
  inFlight(): RunRecord[];
  /** Stops runs left by an earlier orchestrator. */
  recover(): Promise<RunRecord[]>;
}

export type ProviderOptions = ClaudeAgentOptions;

export const AGENT_PROVIDERS = ['claude'] as const;
export type AgentProviderName = (typeof AGENT_PROVIDERS)[number];
export const DEFAULT_PROVIDER: AgentProviderName = 'claude';

export class UnknownProvider extends Error {}

/** Refuses anything but a known provider, naming the key and never echoing more than a short prefix of the value. */
export function checkProvider(value: unknown, key = 'agent.provider'): AgentProviderName {
  if (typeof value === 'string' && (AGENT_PROVIDERS as readonly string[]).includes(value)) return value as AgentProviderName;
  const shown = typeof value === 'string' ? JSON.stringify(value.slice(0, 40)) : typeof value;
  throw new UnknownProvider(`${key}: unknown provider ${shown}; supported: ${AGENT_PROVIDERS.join(', ')}`);
}

export function createAgent(provider: unknown, options: ProviderOptions): SupervisedAgent {
  switch (checkProvider(provider)) {
    case 'claude':
      return new ClaudeCodeAgent(options);
  }
}
