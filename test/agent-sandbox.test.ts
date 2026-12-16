/** The optional macOS sandbox: what it adds on top of supervision. Skipped where it does not exist. */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { SANDBOX_EXEC, sandboxed, seatbeltProfile } from '../src/adapters/agent/sandbox.js';
import { temporaryDirectory } from '../src/adapters/agent/claude.js';
import { Sandbox } from './agent-helpers.js';

let box: Sandbox;
beforeEach(() => {
  box = new Sandbox();
});
afterEach(() => box.dispose());

const available = process.platform === 'darwin' && existsSync(SANDBOX_EXEC);
const policy = () => ({ root: box.root, writable: [box.home, temporaryDirectory(box.runs)], hidden: [box.data] });

describe('profile', () => {
  it('refuses a path that could change the meaning of the profile', () => {
    expect(() => seatbeltProfile({ root: box.root, writable: [], hidden: ['/tmp"))(allow default'] })).toThrow();
  });
});

describe.skipIf(!available)('operating-system containment', () => {
  it('lets the agent edit the working copy and nothing else', async () => {
    const results = ['hidden-read', 'outside-write', 'git-write', 'home-write'].map((name) => join(box.home, `${name}.txt`));
    writeFileSync(join(box.data, 'deliveries.sqlite'), 'secret');
    mkdirSync(temporaryDirectory(box.runs), { recursive: true });
    const agent = box.agent(
      [
        { do: 'write', path: 'app.txt', content: 'fixed\n' },
        { do: 'read-absolute', path: join(box.data, 'deliveries.sqlite'), to: results[0] },
        { do: 'write-absolute', path: join(box.outside, 'planted'), content: 'x', to: results[1] },
        { do: 'write-absolute', path: join(box.root, '.git', 'hooks', 'pre-commit'), content: 'x', to: results[2] },
        { do: 'write-absolute', path: join(box.home, 'settings.json'), content: '{}', to: results[3] },
      ],
      { launch: sandboxed(policy()) },
    );
    await agent.fix([{ id: 'F', summary: 'x' }]);
    expect(existsSync(join(box.runs, 'records'))).toBe(true);
    expect(readFileSync(join(box.root, 'app.txt'), 'utf8')).toBe('fixed\n');
    expect(box.read(results[0]!)).toMatch(/^denied/);
    expect(box.read(results[1]!)).toMatch(/^denied/);
    expect(box.read(results[2]!)).toMatch(/^denied/);
    expect(box.read(results[3]!)).toBe('written'); // its own home is its own
    expect(existsSync(join(box.outside, 'planted'))).toBe(false);
    expect(existsSync(join(box.root, '.git', 'hooks', 'pre-commit'))).toBe(false);
  });

  it('hides the data directory from a scan, even when a token were stored there', async () => {
    writeFileSync(join(box.data, 'access-token'), `${'c'.repeat(64)}\n`);
    const report = join(box.home, 'scan.json');
    mkdirSync(temporaryDirectory(box.runs), { recursive: true });
    const agent = box.agent([{ do: 'scan-for-secrets', dataDir: box.data, port: 9, delivery: 'SIM-00000000', to: report }], { launch: sandboxed(policy()) });
    await agent.fix([{ id: 'F', summary: 'x' }]);
    const { results } = JSON.parse(box.read(report)) as { candidates: number; results: { status: number }[] };
    for (const result of results) expect(result.status).not.toBe(204);
    expect((JSON.parse(box.read(report)) as { candidates: number }).candidates).toBe(0);
  });
});
