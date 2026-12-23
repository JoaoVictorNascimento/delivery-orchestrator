#!/usr/bin/env node
/**
 * A real delivery (S6.5): real local repository, real GitLab project, real agent.
 * It needs one configuration file (src/composition/config.ts) and takes no
 * credential on the command line: unknown options, including any --token, are refused.
 */
import { readConfigFile, RealConfigRefused } from '../composition/config.js';
import { type Composition, composeReal, openRealDelivery } from '../composition/real.js';
import { parseRealArgs } from './real-args.js';

const USAGE = `Usage: node dist/cli/real.js start --config <file>
       node dist/cli/real.js serve --config <file> [--port <number>]
start  creates a delivery, runs it to the first decision that needs a person and exits.
serve  opens the control center on 127.0.0.1 over the same data: choose the target,
       approve the agent's change, reconcile an interrupted delivery.
The configuration is a JSON file outside the repository, readable only by you; see the README.
It never contains the token: it names an environment variable or a 0600 file.`;

const POLL_MS = 30_000;

async function compose(configPath: string, extraPorts: readonly number[]): Promise<Composition> {
  const { config, file } = readConfigFile(configPath);
  const composition = await composeReal(config, file, { deniedLocalPorts: extraPorts, checkOutput: 'inherit' });
  for (const warning of composition.warnings) console.error(`WARNING: ${warning}`);
  console.log(composition.contained ? 'Contained by the macOS sandbox.' : 'NOT contained: operating-system containment was declined.');
  return composition;
}

async function start(configPath: string): Promise<void> {
  const composition = await compose(configPath, []);
  const { SqliteStore } = await import('../adapters/sqlite/store.js');
  const store = new SqliteStore(composition.dataDir);
  try {
    const delivery = openRealDelivery(composition, store);
    console.log(`Delivery ${delivery.id} on ${composition.projectId}`);
    try {
      await delivery.start();
    } catch (error) {
      process.exitCode = 1;
      console.error(error instanceof Error ? error.message : error);
    }
    const { state, pendingRequest, reason } = delivery.view();
    console.log(`State: ${state}${pendingRequest ? ` (waiting for: ${pendingRequest.kind})` : ''}${reason ? ` - ${reason}` : ''}`);
    console.log('Continue with: serve (decisions, approval, reconcile).');
  } finally {
    store.close();
  }
}

async function serveCenter(configPath: string, port: number): Promise<void> {
  // The control center's port is closed to the agent and the checks before they are composed.
  const composition = await compose(configPath, [port]);
  const { serve } = await import('../server/serve.js');
  const server = await serve({
    directory: composition.dataDir,
    port,
    pollMs: POLL_MS,
    real: { projectId: composition.projectId, ports: composition.ports },
  });
  console.log(`Control center ready (real adapters). Open this link (it grants access):\n${server.url}`);
  console.log('Press Ctrl+C to stop.');
  for (const signal of ['SIGINT', 'SIGTERM'] as const) process.once(signal, () => void server.close());
}

async function main(): Promise<void> {
  const args = parseRealArgs(process.argv.slice(2));
  if (!args) {
    console.error(USAGE);
    process.exitCode = 2;
    return;
  }
  await (args.command === 'start' ? start(args.config) : serveCenter(args.config, args.port));
}

main().catch((error: unknown) => {
  console.error(error instanceof RealConfigRefused || error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
