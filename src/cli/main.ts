#!/usr/bin/env node
import { mkdirSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { createInterface } from 'node:readline';
import { parseArgs } from 'node:util';
import { CRASH_POINTS, type CrashPoint } from '../adapters/fake/persisted-world.js';
import { type Decider, type Durability, runDemo, SCENARIOS, type Scenario, scriptedDecider } from './demo.js';

const USAGE = `Usage: delivery serve [--data-dir <directory>] [--port <number>]
       delivery demo [--scenario ${SCENARIOS.join('|')}]
       [--data-dir <directory>] [--crash-after ${CRASH_POINTS.join('|')}]
Without --scenario you make the decisions yourself. All data is synthetic.
With --data-dir the delivery is saved: run the same command again to continue it.
--crash-after kills the process right after that synthetic effect.
serve opens the local control center on 127.0.0.1 and keeps its data in
--data-dir (default ~/.delivery-orchestrator/control-center, outside any working
copy that an agent edits). It prints the link to open.`;

function interactiveDecider(): Decider & { close(): void } {
  const rl = createInterface({ input: process.stdin });
  const lines = rl[Symbol.asyncIterator]();
  const ask = async (question: string) => {
    process.stdout.write(question);
    const next = await lines.next();
    if (next.done) throw new Error('input closed before a decision was made');
    return next.value.trim();
  };
  return {
    target: (options) => ask(`Target branch (${options.join(', ')}): `),
    async validation() {
      for (;;) {
        const answer = (await ask('Approve the correction? (yes/no): ')).toLowerCase();
        if (answer === 'yes') return { approve: true };
        if (answer === 'no') return { approve: false, feedback: await ask('Why? ') };
      }
    },
    close: () => rl.close(),
  };
}

async function openDurability(directory: string, crashAfter: CrashPoint | undefined) {
  // Loaded on demand: node:sqlite prints an experimental warning on Node 22.
  const { SqliteStore } = await import('../adapters/sqlite/store.js');
  mkdirSync(directory, { recursive: true, mode: 0o700 });
  return {
    store: new SqliteStore(directory),
    worldFile: join(directory, 'synthetic-world.json'),
    afterEffect(effect: CrashPoint) {
      if (effect !== crashAfter) return;
      console.log(`[SIMULATED] Killing the process after: ${effect}`);
      process.kill(process.pid, 'SIGKILL');
    },
  } satisfies Durability & { store: { close(): void } };
}

const { values, positionals } = parseArgs({
  options: {
    scenario: { type: 'string' },
    'data-dir': { type: 'string' },
    'crash-after': { type: 'string' },
    port: { type: 'string' },
  },
  allowPositionals: true,
});
const scenario = values.scenario as Scenario | undefined;
const directory = values['data-dir'];
const crashAfter = values['crash-after'] as CrashPoint | undefined;

const port = values.port === undefined ? undefined : Number(values.port);

async function runControlCenter(): Promise<void> {
  // Loaded on demand, like the store.
  const { serve } = await import('../server/serve.js');
  const server = await serve({ directory: directory ?? join(homedir(), '.delivery-orchestrator', 'control-center'), ...(port === undefined ? {} : { port }) });
  console.log(`[SIMULATED] Control center ready. Open this link (it grants access):\n${server.url}`);
  console.log('Press Ctrl+C to stop.');
  for (const signal of ['SIGINT', 'SIGTERM'] as const) {
    process.once(signal, () => void server.close());
  }
}

if (
  positionals[0] === 'serve' &&
  scenario === undefined &&
  crashAfter === undefined &&
  (port === undefined || (Number.isInteger(port) && port > 0 && port < 65536))
) {
  await runControlCenter().catch((error: unknown) => {
    console.error(error instanceof Error ? error.message : error);
    process.exitCode = 1;
  });
} else if (
  positionals[0] !== 'demo' ||
  port !== undefined ||
  (scenario !== undefined && !SCENARIOS.includes(scenario)) ||
  (crashAfter !== undefined && (directory === undefined || !CRASH_POINTS.includes(crashAfter)))
) {
  console.error(USAGE);
  process.exitCode = 2;
} else {
  const interactive = scenario === undefined ? interactiveDecider() : undefined;
  let durability: Awaited<ReturnType<typeof openDurability>> | undefined;
  try {
    durability = directory === undefined ? undefined : await openDurability(directory, crashAfter);
    await runDemo(scenario ?? 'feedback', interactive ?? scriptedDecider(scenario!), console.log, durability);
  } catch (error) {
    console.error(error instanceof Error ? error.message : error);
    process.exitCode = 1;
  } finally {
    interactive?.close();
    durability?.store.close();
  }
}
