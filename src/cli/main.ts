#!/usr/bin/env node
import { createInterface } from 'node:readline';
import { parseArgs } from 'node:util';
import { type Decider, runDemo, SCENARIOS, type Scenario, scriptedDecider } from './demo.js';

const USAGE = `Usage: delivery demo [--scenario ${SCENARIOS.join('|')}]
Without --scenario you make the decisions yourself. All data is synthetic.`;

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

const { values, positionals } = parseArgs({
  options: { scenario: { type: 'string' } },
  allowPositionals: true,
});
const scenario = values.scenario as Scenario | undefined;

if (positionals[0] !== 'demo' || (scenario !== undefined && !SCENARIOS.includes(scenario))) {
  console.error(USAGE);
  process.exitCode = 2;
} else {
  const interactive = scenario === undefined ? interactiveDecider() : undefined;
  try {
    await runDemo(scenario ?? 'feedback', interactive ?? scriptedDecider(scenario!), console.log);
  } catch (error) {
    console.error(error instanceof Error ? error.message : error);
    process.exitCode = 1;
  } finally {
    interactive?.close();
  }
}
