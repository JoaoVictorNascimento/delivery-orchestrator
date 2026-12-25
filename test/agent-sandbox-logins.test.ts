/** The logins of other coding agents and tools are hidden from a contained process (S7.0). */
import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, realpathSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { contained } from '../src/adapters/agent/contained.js';
import { developerSecrets, SANDBOX_EXEC, sandboxed } from '../src/adapters/agent/sandbox.js';

const available = process.platform === 'darwin' && existsSync(SANDBOX_EXEC);
const LOGINS = ['.codex', '.cursor', '.gemini', '.config/opencode', '.config/github-copilot', '.config/glab-cli', '.kube', '.azure', 'Library/Application Support/Cursor'];

let directory: string;
let home: string;
let root: string;
beforeEach(() => {
  directory = realpathSync(mkdtempSync(join(tmpdir(), 'delivery-s70-')));
  home = join(directory, 'home');
  root = join(directory, 'repo');
  mkdirSync(root);
  for (const name of LOGINS) {
    mkdirSync(join(home, name), { recursive: true });
    writeFileSync(join(home, name, 'auth.json'), 'synthetic-login');
  }
  writeFileSync(join(home, '.pypirc'), 'synthetic-login');
});
afterEach(() => rmSync(directory, { recursive: true, force: true }));

describe('developerSecrets', () => {
  it('lists the logins of other agents and tools', () => {
    const found = developerSecrets(home, [root]);
    for (const name of [...LOGINS, '.pypirc']) expect(found).toContain(join(home, name));
  });

  it('keeps a legitimate agent home usable: a needed path is never hidden', () => {
    const found = developerSecrets(home, [join(home, '.codex'), join(home, '.cursor', 'auth.json')]);
    expect(found).not.toContain(join(home, '.codex'));
    expect(found).not.toContain(join(home, '.cursor'));
    expect(found).toContain(join(home, '.gemini'));
  });
});

describe.skipIf(!available)('operating-system containment of logins', () => {
  it('denies reading a file under each hidden login directory (EPERM)', () => {
    const hidden = developerSecrets(home, [root]);
    const launch = sandboxed({ root, writable: [], hidden });
    for (const name of [...LOGINS, '.pypirc']) {
      const file = name === '.pypirc' ? join(home, name) : join(home, name, 'auth.json');
      const { binary, args } = launch('/bin/cat', [file]);
      const result = spawnSync(binary, args, { encoding: 'utf8' });
      expect(result.status, name).not.toBe(0);
      expect(result.stderr, name).toMatch(/Operation not permitted/);
      expect(result.stdout, name).toBe('');
    }
  });

  it('still reads a file outside the hidden list, so the control works', () => {
    writeFileSync(join(root, 'ok.txt'), 'ok');
    const { binary, args } = sandboxed({ root, writable: [], hidden: developerSecrets(home, [root]) })('/bin/cat', [join(root, 'ok.txt')]);
    expect(execFileSync(binary, args, { encoding: 'utf8' })).toBe('ok');
    expect(dirname(join(root, 'ok.txt'))).toBe(root);
  });
});

describe('an agent installed under a login directory (the ~/.claude/local layout)', () => {
  const layout = () => {
    mkdirSync(join(home, '.claude', 'local'), { recursive: true });
    writeFileSync(join(home, '.claude', 'credentials.json'), 'synthetic-login');
    writeFileSync(join(home, '.claude', 'local', 'tool.txt'), 'install');
    const real = join(directory, 'agent-binary.mjs');
    writeFileSync(real, '#!/bin/sh\nexit 0\n', { mode: 0o755 });
    const binary = join(home, '.claude', 'local', 'claude');
    symlinkSync(real, binary); // the binary is a link, so only its real path is what the process runs
    return { binary, real };
  };

  it('exposes only the install directory to the agent; the login files stay hidden', () => {
    mkdirSync(join(home, '.claude', 'local'), { recursive: true });
    writeFileSync(join(home, '.claude', 'credentials.json'), 'synthetic-login');
    const hidden = developerSecrets(home, [root, join(home, '.claude', 'local')]);
    expect(hidden).toContain(join(home, '.claude', 'credentials.json'));
    expect(hidden).not.toContain(join(home, '.claude', 'local'));
    expect(hidden).not.toContain(join(home, '.claude'));
  });

  it.skipIf(!available)('a check cannot read the login files nor the install directory', () => {
    const { binary } = layout();
    const composed = contained({
      binary,
      root,
      runsDirectory: join(directory, 'runs'),
      home: join(directory, 'agent-home'),
      dataDirectory: join(directory, 'data'),
      checks: [{ name: 'x', command: ['/bin/cat'] }],
      developerHome: home,
    });
    expect(composed.contained).toBe(true);
    const launch = composed.checks[0]!.launch!;
    for (const file of [join(home, '.claude', 'credentials.json'), join(home, '.claude', 'local', 'tool.txt'), join(home, '.codex', 'auth.json')]) {
      const { binary: program, args } = launch('/bin/cat', [file], { root, home: join(directory, 'check-home'), tmp: directory });
      const result = spawnSync(program, args, { encoding: 'utf8' });
      expect(result.stderr, file).toMatch(/Operation not permitted/);
    }
  });
});
