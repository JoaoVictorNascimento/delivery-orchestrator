#!/usr/bin/env node
/**
 * Opt-in manual verification of the real agent (S6). It is not part of the
 * control center: `serve` and `demo` never start an agent.
 */
import { readFileSync, realpathSync, writeFileSync } from 'node:fs';
import { parseArgs } from 'node:util';
import { contained, type ContainedOptions } from '../adapters/agent/contained.js';
import { parseFindings } from '../adapters/agent/answer.js';
import { GitRepository, type RepositoryIdentity } from '../adapters/git/repository.js';

const USAGE = `Usage: node dist/cli/agent.js review|fix|validate --config <file> [--findings <file>]
The configuration is a JSON file outside the repository:
  { "enableRealAgent": true, "root": "...", "gitCommonDir": "...", "binary": "/abs/claude",
    "home": "/abs/agent-home", "runsDirectory": "/abs/runs", "dataDirectory": "/abs/data",
    "checks": [{ "name": "test", "command": ["node", "--test"] }],
    "model"?, "passEnv"?, "deniedLocalPorts"?, "allowUncontained"? }
review writes its findings to --findings; fix reads them from there; validate runs the checks.`;

type Config = RepositoryIdentity & ContainedOptions & { readonly enableRealAgent?: boolean };

async function main(): Promise<void> {
  const { values, positionals } = parseArgs({
    options: { config: { type: 'string' }, findings: { type: 'string' } },
    allowPositionals: true,
  });
  const [command] = positionals;
  if (!values.config || !['review', 'fix', 'validate'].includes(command ?? '') || (command !== 'validate' && !values.findings)) {
    console.error(USAGE);
    process.exitCode = 2;
    return;
  }
  const file = realpathSync.native(values.config);
  const { enableRealAgent, gitCommonDir, ...options } = JSON.parse(readFileSync(file, 'utf8')) as Config;
  if (enableRealAgent !== true) throw new Error('the configuration does not set "enableRealAgent": true; nothing was started');
  const composed = contained(options);
  const repository = new GitRepository({ root: options.root, gitCommonDir, checks: composed.checks, checkOutput: 'inherit' });
  if (await repository.contains(file)) throw new Error('the configuration file must be outside the repository');
  console.log(composed.contained ? 'Contained by the macOS sandbox.' : 'WARNING: running without operating-system containment.');

  await composed.agent.verifyIntegrity();
  if (command === 'review') {
    const { findings } = await composed.agent.review();
    writeFileSync(values.findings!, JSON.stringify({ findings }, null, 2), { mode: 0o600 });
    console.log(JSON.stringify(findings, null, 2));
  } else if (command === 'fix') {
    await composed.agent.fix(parseFindings(readFileSync(values.findings!, 'utf8')));
    console.log('The agent finished. Inspect the change, then run validate.');
  } else {
    const result = await repository.runChecks();
    if (!result.passed) process.exitCode = 1;
    console.log(JSON.stringify(result, null, 2));
  }
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
