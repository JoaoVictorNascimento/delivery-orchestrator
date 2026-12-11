#!/usr/bin/env node
/** Inspect, validate and commit in a real local repository (S4). No remote operations. */
import { readFileSync, realpathSync } from 'node:fs';
import { parseArgs } from 'node:util';
import type { Check } from '../adapters/git/checks.js';
import { GitRepository, type RepositoryIdentity } from '../adapters/git/repository.js';

const USAGE = `Usage: node dist/cli/local.js identify <directory>
       node dist/cli/local.js inspect  --config <file>
       node dist/cli/local.js validate --config <file>
       node dist/cli/local.js commit   --config <file> --content <id> --base <revision> --branch <name> [--message <text>]
The configuration is a JSON file outside the repository:
  { "root": "...", "gitCommonDir": "...", "checks": [{ "name": "test", "command": ["pnpm", "test"] }] }
commit takes the values that inspect printed: it commits exactly that content, or nothing.`;

interface Config extends RepositoryIdentity {
  readonly checks: readonly Check[];
}

const isCheck = (check: Partial<Check> | null): boolean =>
  typeof check?.name === 'string' &&
  Array.isArray(check.command) &&
  check.command.every((part) => typeof part === 'string') &&
  (check.timeoutMs === undefined || (Number.isInteger(check.timeoutMs) && check.timeoutMs > 0)) &&
  (check.env === undefined || (Array.isArray(check.env) && check.env.every((name) => typeof name === 'string')));

async function open(file: string, message: string | undefined): Promise<GitRepository> {
  const { root, gitCommonDir, checks } = JSON.parse(readFileSync(realpathSync.native(file), 'utf8')) as Config;
  if (!Array.isArray(checks) || !checks.every(isCheck)) {
    throw new Error('checks must be a list of { name, command: [text, ...], timeoutMs?, env? }');
  }
  const repository = new GitRepository({
    root,
    gitCommonDir,
    checks,
    checkOutput: 'inherit',
    ...(message === undefined ? {} : { commitMessage: message }),
  });
  // Repository content must not be able to change which checks are required.
  if (await repository.contains(file)) {
    throw new Error('the configuration file must be outside the repository');
  }
  return repository;
}

for (const signal of ['SIGINT', 'SIGTERM', 'SIGHUP'] as const) {
  process.on(signal, () => process.exit(130)); // exiting also stops running checks
}

async function main(): Promise<void> {
  const { values, positionals } = parseArgs({
    options: {
      config: { type: 'string' },
      content: { type: 'string' },
      base: { type: 'string' },
      branch: { type: 'string' },
      message: { type: 'string' },
    },
    allowPositionals: true,
  });
  const [command, directory] = positionals;
  const print = (value: unknown) => console.log(JSON.stringify(value, undefined, 2));

  if (command === 'identify' && directory) return print(await GitRepository.identify(directory));
  const { config, content, base, branch, message } = values;
  if (config && command === 'inspect') return print(await (await open(config, message)).describe());
  if (config && command === 'validate') {
    const result = await (await open(config, message)).runChecks();
    if (!result.passed) process.exitCode = 1;
    return print(result);
  }
  if (config && command === 'commit' && content && base && branch) {
    const repository = await open(config, message);
    const authorized = { contentId: content, baseRevision: base, branch, uncommitted: true };
    const checks = await repository.runChecks();
    if (!checks.passed) throw new Error('required checks failed; nothing was committed');
    const commit = checks.contentId === content ? await repository.commit(authorized) : undefined;
    if (!commit) throw new Error('content, base or branch differ from the authorized ones; nothing was committed');
    return print(commit);
  }
  console.error(USAGE);
  process.exitCode = 2;
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
