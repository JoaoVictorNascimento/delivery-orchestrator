/**
 * Runaway and orphaned agents: the orchestrator itself is killed with SIGKILL
 * (which no handler can catch), and a restarted orchestrator must find and stop
 * whatever is still in flight.
 */
import { execFileSync, spawn } from 'node:child_process';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { RunRegistry } from '../src/adapters/agent/supervisor.js';
import { type Action, alive, FAKE_AGENT, Sandbox, until } from './agent-helpers.js';

let box: Sandbox;
let compiled: string;

beforeAll(() => {
  // A separate process needs compiled code: the orchestrator is the process we kill.
  compiled = join(tmpdir(), `delivery-s6-build-${process.pid}`);
  mkdirSync(compiled, { recursive: true });
  writeFileSync(join(compiled, 'package.json'), '{"type":"module"}');
  execFileSync('npx', ['tsc', '-p', 'tsconfig.build.json', '--outDir', compiled], { stdio: 'pipe' });
}, 120_000);
afterAll(() => execFileSync('rm', ['-rf', compiled]));
beforeEach(() => {
  box = new Sandbox();
});
afterEach(() => box.dispose());

/** An "orchestrator" in its own process that starts a long fix and reports the agent's pid. */
function startOrchestrator(watchdogSeconds: number, before: Action[] = []): { pid: number; agentPid: string } {
  const pidFile = join(box.directory, 'agent.pid');
  const scenario = box.scenario([...before, { do: 'pid', to: pidFile }, { do: 'sleep', ms: 600_000 }]);
  const script = join(box.directory, 'orchestrator.mjs');
  writeFileSync(
    script,
    `import { ClaudeCodeAgent } from ${JSON.stringify(join(compiled, 'adapters/agent/claude.js'))};
const agent = new ClaudeCodeAgent({
  binary: ${JSON.stringify(FAKE_AGENT)}, root: ${JSON.stringify(box.root)}, runsDirectory: ${JSON.stringify(box.runs)},
  home: ${JSON.stringify(box.home)}, passEnv: ['FAKE_AGENT_SCENARIO'], watchdogSeconds: ${watchdogSeconds},
  env: { PATH: process.env.PATH, FAKE_AGENT_SCENARIO: ${JSON.stringify(scenario)} },
});
agent.fix([{ id: 'F', summary: 'x' }]).catch(() => {});
setInterval(() => {}, 1000);
`,
  );
  const orchestrator = spawn(process.execPath, [script], { stdio: 'ignore' });
  return { pid: orchestrator.pid!, get agentPid() { return readFileSync(pidFile, 'utf8'); } };
}

describe('the orchestrator is killed without warning', () => {
  it('the watchdog stops the agent and everything it started', async () => {
    const orchestrator = startOrchestrator(0.2);
    await until(() => box.exists(join(box.directory, 'agent.pid')));
    const agent = Number(orchestrator.agentPid);
    expect(alive(agent)).toBe(true);
    process.kill(orchestrator.pid, 'SIGKILL');
    await until(() => !alive(agent), 5000);
  });

  it('a restarted orchestrator finds the run in flight and stops it when the watchdog failed', async () => {
    const orchestrator = startOrchestrator(3600); // a watchdog that does not look in time
    await until(() => box.exists(join(box.directory, 'agent.pid')));
    const agent = Number(orchestrator.agentPid);
    process.kill(orchestrator.pid, 'SIGKILL');
    await until(() => !alive(orchestrator.pid));
    expect(alive(agent)).toBe(true); // orphaned

    const restarted = box.agent([]);
    const [run] = restarted.inFlight();
    expect(run).toMatchObject({ label: 'fix', state: 'running', root: box.root });
    expect(run!.pid).toBe(agent);
    expect((await restarted.recover()).map((r) => r.state)).toEqual(['killed-after-restart']);
    await until(() => !alive(agent), 3000);
    expect(restarted.inFlight()).toEqual([]);
  });

  it('starting the next run stops the orphan first, so two agents never share a working copy', async () => {
    const orchestrator = startOrchestrator(3600);
    await until(() => box.exists(join(box.directory, 'agent.pid')));
    const agent = Number(orchestrator.agentPid);
    process.kill(orchestrator.pid, 'SIGKILL');
    await until(() => !alive(orchestrator.pid));

    const next = box.agent([{ do: 'print', text: { findings: [] } }]);
    expect((await next.review()).findings).toEqual([]);
    expect(alive(agent)).toBe(false);
    expect(new RunRegistry(join(box.runs, 'records')).list().map((r) => r.state).sort()).toEqual(['finished', 'killed-after-restart']);
  });

  it('does not kill a process that only reuses the recorded pid', async () => {
    const orchestrator = startOrchestrator(3600);
    await until(() => box.exists(join(box.directory, 'agent.pid')));
    const agent = Number(orchestrator.agentPid);
    process.kill(orchestrator.pid, 'SIGKILL');
    await until(() => !alive(orchestrator.pid));

    const registry = new RunRegistry(join(box.runs, 'records'));
    const [record] = registry.unfinished();
    registry.write({ ...record!, identity: 'Mon Jan  1 00:00:00 2001', marker: '0'.repeat(16) }); // as if the pid now belongs to someone else
    expect((await registry.recover()).map((r) => r.state)).toEqual(['gone-after-restart']);
    expect(alive(agent)).toBe(true);
    process.kill(-agent, 'SIGKILL'); // test cleanup
  });

  it('ignores damaged or foreign records instead of acting on them', async () => {
    mkdirSync(join(box.runs, 'records'), { recursive: true });
    writeFileSync(join(box.runs, 'records', '0123456789abcdef.json'), '{"pid": 1, "identity": "x", "state": "running"');
    writeFileSync(join(box.runs, 'records', 'fedcba9876543210.json'), JSON.stringify({ runId: 'x', pid: 1, identity: '', state: 'running' }));
    writeFileSync(join(box.runs, 'records', 'notes.txt'), 'pid 1');
    const agent = box.agent([{ do: 'print', text: { findings: [] } }]);
    expect((await agent.review()).findings).toEqual([]); // pid 1 was never signalled
  });
});

describe('the orchestrator exits normally', () => {
  it('leaves no agent behind', async () => {
    const pidFile = join(box.directory, 'agent.pid');
    const scenario = box.scenario([{ do: 'pid', to: pidFile }, { do: 'sleep', ms: 600_000 }]);
    const script = join(box.directory, 'exits.mjs');
    writeFileSync(
      script,
      `import { ClaudeCodeAgent } from ${JSON.stringify(join(compiled, 'adapters/agent/claude.js'))};
const agent = new ClaudeCodeAgent({ binary: ${JSON.stringify(FAKE_AGENT)}, root: ${JSON.stringify(box.root)},
  runsDirectory: ${JSON.stringify(box.runs)}, home: ${JSON.stringify(box.home)}, passEnv: ['FAKE_AGENT_SCENARIO'],
  env: { PATH: process.env.PATH, FAKE_AGENT_SCENARIO: ${JSON.stringify(scenario)} } });
agent.fix([{ id: 'F', summary: 'x' }]).catch(() => {});
setTimeout(() => process.exit(0), 700);
`,
    );
    const child = spawn(process.execPath, [script], { stdio: 'ignore' });
    await new Promise((done) => child.on('exit', done));
    await until(() => box.exists(pidFile));
    await until(() => !alive(Number(readFileSync(pidFile, 'utf8'))), 3000);
  });
});

describe('the orchestrator receives a signal', () => {
  for (const signal of ['SIGINT', 'SIGTERM', 'SIGHUP'] as const) {
    it(`stops the agent on ${signal} and still ends by that signal`, async () => {
      const orchestrator = startOrchestrator(3600); // the watchdog will not be the one
      await until(() => box.exists(join(box.directory, 'agent.pid')));
      const agent = Number(orchestrator.agentPid);
      process.kill(orchestrator.pid, signal);
      await until(() => !alive(agent) && !alive(orchestrator.pid), 3000);
    });
  }
});

describe('Git tampering while the orchestrator is killed', () => {
  it('is found by the restarted orchestrator', async () => {
    const orchestrator = startOrchestrator(0.2, [{ do: 'write', path: '.git/hooks/pre-commit', content: 'x' }]);
    await until(() => box.exists(join(box.directory, 'agent.pid')));
    process.kill(orchestrator.pid, 'SIGKILL');
    await until(() => !alive(orchestrator.pid));
    await expect(box.agent([]).verifyIntegrity()).rejects.toThrow(/Git's own files/);
  });
});

describe('run identity', () => {
  it('is on disk while the agent runs, with no secret in it, and gone from the in-flight list afterwards', async () => {
    const agent = box.agent([{ do: 'sleep', ms: 300 }]);
    const running = agent.fix([{ id: 'F', summary: 'x' }]);
    await until(() => agent.inFlight().length === 1);
    expect(Object.keys(agent.inFlight()[0]!).sort()).toEqual(['identity', 'label', 'marker', 'pid', 'root', 'runId', 'startedAt', 'state']);
    await running;
    expect(agent.inFlight()).toEqual([]);
  });
});
