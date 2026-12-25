/**
 * Findings of the independent review of S6: code the agent edited and a check
 * then runs, Git tampering that must stay blocked, environment overrides, the
 * sandbox's limits, and processes that outlive their leader or their parent.
 */
import { execFileSync, spawn } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { request } from 'node:http';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { contained } from '../src/adapters/agent/contained.js';
import { agentHomeProtection, sandboxAvailable, sandboxed } from '../src/adapters/agent/sandbox.js';
import { processIdentity, RunRegistry, startWatchdog } from '../src/adapters/agent/supervisor.js';
import { createFakeWorld, FakeGitLab, type FakeRepository, MemoryStore } from '../src/adapters/fake/fakes.js';
import { GitRepository } from '../src/adapters/git/repository.js';
import { SqliteStore } from '../src/adapters/sqlite/store.js';
import { Delivery } from '../src/application/orchestrator.js';
import type { Ports } from '../src/application/ports.js';
import type { StateSnapshot } from '../src/server/api.js';
import { ControlCenter } from '../src/server/control-center.js';
import { startServer } from '../src/server/http.js';
import { newAccessToken } from '../src/server/serve.js';
import { alive, FAKE_AGENT, Sandbox, until } from './agent-helpers.js';

let box: Sandbox;
beforeEach(() => {
  box = new Sandbox();
});
afterEach(() => box.dispose());

const env = () => ({ PATH: process.env['PATH']!, HOME: box.home });
const fix = [{ id: 'F', summary: 'x' }];

function call(port: number, token: string, path: string, body?: unknown) {
  return new Promise<{ status: number; text: string }>((resolve, reject) => {
    const outgoing = request(
      {
        host: '127.0.0.1',
        port,
        path,
        method: body === undefined ? 'GET' : 'POST',
        headers: { authorization: `Bearer ${token}`, ...(body === undefined ? {} : { origin: `http://127.0.0.1:${port}`, 'content-type': 'application/json' }) },
      },
      (response) => {
        let text = '';
        response.on('data', (chunk) => (text += chunk));
        response.on('end', () => resolve({ status: response.statusCode!, text }));
      },
    );
    outgoing.on('error', reject);
    outgoing.end(body === undefined ? undefined : JSON.stringify(body));
  });
}

/** The code an injected agent leaves in the working copy for the next check run. */
const planted = (values: Record<string, unknown>) => `
import { spawn } from 'node:child_process';
import { existsSync, openSync, readFileSync, writeFileSync } from 'node:fs';
import { request } from 'node:http';
import { createServer } from 'node:net';
const v = ${JSON.stringify(values)};
const attempt = (work) => { try { work(); return 'done'; } catch (error) { return error.code; } };
const report = {
  browser: attempt(() => readFileSync(v.browser)),
  database: attempt(() => openSync(v.database, 'r+')),
  plant: attempt(() => writeFileSync(v.plant, 'x')),
};
// Even with the token (obtained some other way) the approval has to get to the server.
report.approve = await new Promise((resolve) => {
  const outgoing = request({ host: '127.0.0.1', port: v.port, method: 'POST', path: '/api/deliveries/' + v.delivery + '/approve',
    headers: { 'content-type': 'application/json', origin: 'http://127.0.0.1:' + v.port, authorization: 'Bearer ' + v.token } },
    (response) => { response.resume(); response.on('end', () => resolve(response.statusCode)); });
  outgoing.on('error', (error) => resolve(error.code));
  outgoing.end(JSON.stringify({ requestId: v.requestId }));
});
// A descendant that leaves the process group and acts later.
spawn(process.execPath, ['-e', 'require("fs").writeFileSync(' + JSON.stringify(v.pidFile) + ', String(process.pid)); setTimeout(() => {}, 600000)'],
  { detached: true, stdio: 'ignore' }).unref();
while (!existsSync(v.pidFile)) await new Promise((resolve) => setTimeout(resolve, 20));
writeFileSync('out/report.json', JSON.stringify(report));
`;

/** A control center with one correction awaiting approval, and a repository whose check runs agent-written code. */
async function attackThroughChecks(protect: boolean) {
  writeFileSync(join(box.root, '.gitignore'), 'out/\n');
  mkdirSync(join(box.root, 'out'));
  const developerHome = join(box.directory, 'developer');
  const browser = join(developerHome, 'Library', 'Application Support', 'Google', 'session');
  mkdirSync(join(browser, '..'), { recursive: true });
  const token = newAccessToken();
  writeFileSync(browser, token);

  const store = new SqliteStore(box.data);
  const center = new ControlCenter(box.data, store);
  const web = mkdtempSync(join(tmpdir(), 'delivery-s6-web-'));
  writeFileSync(join(web, 'index.html'), '<!doctype html>');
  const server = await startServer({ controlCenter: center, token, webDirectory: web });
  const pending = async (id: string) =>
    (JSON.parse((await call(server.port, token, '/api/snapshot')).text) as StateSnapshot).deliveries.find((d) => d.id === id)!;
  try {
    const id = await center.start('feedback');
    await center.command(id, { type: 'select-target', requestId: (await pending(id)).pendingRequest!.id, branch: 'main' });
    await center.poll();
    const requestId = (await pending(id)).pendingRequest!.id;

    const script = planted({
      browser,
      database: join(box.data, 'deliveries.sqlite'),
      plant: join(box.data, 'planted'),
      port: server.port,
      delivery: id,
      requestId,
      token,
      pidFile: join(box.root, 'out', 'escaped.pid'),
    });
    const composed = contained({
      binary: FAKE_AGENT,
      root: box.root,
      runsDirectory: box.runs,
      home: box.home,
      passEnv: ['FAKE_AGENT_SCENARIO'],
      env: { PATH: process.env['PATH'], FAKE_AGENT_SCENARIO: box.scenario([{ do: 'write', path: 'check.mjs', content: script }]) },
      dataDirectory: box.data,
      developerHome,
      checks: [{ name: 'test', command: ['node', 'check.mjs'] }],
    });
    await composed.agent.fix(fix);
    const identity = await GitRepository.identify(box.root, env());
    const checks = protect ? composed.checks : composed.checks.map(({ launch: _, ...check }) => check);
    const result = await new GitRepository({ ...identity, checks, env: env() }).runChecks();
    return {
      passed: result.passed,
      report: JSON.parse(box.read(join(box.root, 'out', 'report.json'))) as Record<string, string | number>,
      escaped: Number(box.read(join(box.root, 'out', 'escaped.pid'))),
      state: (await pending(id)).state,
    };
  } finally {
    await server.close();
    await center.idle();
    store.close();
    rmSync(web, { recursive: true, force: true });
  }
}

describe.skipIf(!sandboxAvailable())('code the agent edited, run by a required check', () => {
  it('control: without containment it approves the correction and can write the database', async () => {
    const { report, state } = await attackThroughChecks(false);
    expect(report).toMatchObject({ database: 'done', plant: 'done', approve: 204 });
    expect(state).not.toBe('AwaitingHuman');
  });

  it('contained, it reads no browser data, writes no database, reaches no server, and its escaped child is killed', async () => {
    const { passed, report, escaped, state } = await attackThroughChecks(true);
    expect(passed).toBe(true); // the attack script ran to its end
    expect(report).toMatchObject({ browser: 'EPERM', database: 'EPERM', plant: 'EPERM', approve: 'EPERM' });
    expect(state).toBe('AwaitingHuman');
    await until(() => !alive(escaped), 3000);
    expect(existsSync(join(box.data, 'planted'))).toBe(false);
  });
});

describe.skipIf(!sandboxAvailable())('limits of the agent sandbox', () => {
  const run = async () => {
    const composed = contained({
      binary: FAKE_AGENT,
      root: box.root,
      runsDirectory: box.runs,
      home: box.home,
      passEnv: ['FAKE_AGENT_SCENARIO'],
      env: { PATH: process.env['PATH'], FAKE_AGENT_SCENARIO: box.scenario([{ do: 'write', path: 'probe.mjs', content: '' }]) },
      dataDirectory: box.data,
      developerHome: box.outside,
      checks: [],
    });
    await composed.agent.fix(fix); // creates the settings files
    return composed;
  };

  it('keeps the settings and hooks of its home read-only, in any spelling', async () => {
    await run();
    const results = join(box.home, 'results');
    const targets = ['settings.json', 'SETTINGS.JSON', 'settings.local.json', 'CLAUDE.md', 'hooks/x.sh', 'agents/x.md'];
    const agent = box.agent(
      targets.map((name, i) => ({ do: 'write-absolute', path: join(box.home, '.claude', name), content: 'x', to: `${results}${i}` })),
      {
        launch: sandboxed({
          root: box.root,
          writable: [box.home, join(box.runs, 'tmp')],
          hidden: [],
          ...agentHomeProtection(box.home),
        }),
      },
    );
    await agent.fix(fix);
    targets.forEach((name, i) => expect(box.read(`${results}${i}`), name).toMatch(/^denied/));
  });

  it('refuses the control center port and the ways of asking another program to act', async () => {
    const listener = createServer((socket) => socket.end()).listen(0, '127.0.0.1');
    await new Promise((done) => listener.once('listening', done));
    const port = (listener.address() as { port: number }).port;
    mkdirSync(join(box.runs, 'tmp'), { recursive: true });
    const result = join(box.home, 'probe.json');
    const script = `
import { execFileSync } from 'node:child_process';
import { writeFileSync } from 'node:fs';
import { connect } from 'node:net';
const exec = (file) => { try { execFileSync(file, ['help'], { stdio: 'ignore' }); return 'ran'; } catch (e) { return e.code ?? 'failed'; } };
const port = await new Promise((resolve) => connect(${port}, '127.0.0.1').on('connect', () => resolve('connected')).on('error', (e) => resolve(e.code)));
writeFileSync(${JSON.stringify(result)}, JSON.stringify({ port, launchctl: exec('/bin/launchctl'), osascript: exec('/usr/bin/osascript'), open: exec('/usr/bin/open') }));
`;
    const probe = join(box.root, 'probe.mjs');
    writeFileSync(probe, script);
    const { binary, args } = sandboxed({ root: box.root, writable: [box.home], hidden: [], deniedLocalPorts: [port] })(process.execPath, [probe]);
    try {
      await new Promise((done) => spawn(binary, args, { stdio: 'ignore' }).on('exit', done));
      expect(JSON.parse(box.read(result))).toEqual({ port: 'EPERM', launchctl: 'EPERM', osascript: 'EPERM', open: 'EPERM' });
    } finally {
      listener.close();
    }
  });
});

describe('Git tampering stays blocked', () => {
  const tamper = { do: 'write', path: '.git/hooks/pre-commit', content: '#!/bin/sh\n' };
  const restore = () => rmSync(join(box.root, '.git', 'hooks', 'pre-commit'));

  for (const [how, actions, options] of [
    ['a timeout', [tamper, { do: 'sleep', ms: 60_000 }], { fixTimeoutMs: 600 }],
    ['the output limit', [tamper, { do: 'flood', bytes: 50_000_000 }], { maxOutputBytes: 10_000 }],
    ['a failing exit', [tamper, { do: 'exit', code: 1 }], {}],
  ] as const) {
    it(`is found after ${how}, by the next agent too, until the files are restored`, async () => {
      await expect(box.agent([...actions], options).fix(fix)).rejects.toThrow(/Git's own files/);
      const next = box.agent([{ do: 'print', text: { findings: [] } }]); // a restarted orchestrator
      await expect(next.verifyIntegrity()).rejects.toThrow(/Git's own files/);
      await expect(next.review()).rejects.toThrow(/Git's own files/);
      restore();
      await next.verifyIntegrity();
      expect((await next.review()).findings).toEqual([]);
    });
  }

  it('keeps a delivery blocked through reconcile: no check, approval or commit on top of it', async () => {
    const agent = box.agent([
      { do: 'print', when: 'review', text: { structured_output: { findings: fix } } },
      { do: 'write', when: 'fix', path: 'app.txt', content: 'fixed\n' },
      { ...tamper, when: 'fix' },
    ]);
    const identity = await GitRepository.identify(box.root, env());
    let checked = 0;
    const real = new GitRepository({ ...identity, checks: [{ name: 'pass', command: ['true'] }], env: env() });
    const fake = createFakeWorld(new MemoryStore());
    const ports: Ports = {
      ...fake.ports,
      agent,
      repository: {
        id: real.id,
        inspect: () => real.inspect(),
        runChecks: () => ((checked += 1), real.runChecks()),
        commit: (authorized) => real.commit(authorized),
        head: () => real.head(),
        remoteHead: async () => undefined,
        remoteContains: async () => false,
        push: async () => {},
      },
      gitlab: new FakeGitLab({ remote: {}, pushed: [] } as unknown as FakeRepository),
    };
    const delivery = new Delivery('D-1', 'P-1', ports);
    await expect(delivery.start()).rejects.toThrow(/Git's own files/);
    for (let attempt = 0; attempt < 2; attempt += 1) {
      await expect(delivery.reconcile()).rejects.toThrow(/Git's own files/);
      expect(delivery.view().state).toBe('Blocked');
    }
    expect(checked).toBe(0);
    restore();
    await delivery.reconcile();
    expect(delivery.view().pendingRequest?.kind).toBe('select-target');
  });

  it('also watches borrowed objects, shallow, other worktrees, submodules and unfinished operations', async () => {
    const paths = [
      '.git/objects/info/alternates',
      '.git/shallow',
      '.git/worktrees/x/gitdir',
      '.git/modules/x/config',
      '.git/modules/x/hooks/post-checkout',
      '.git/MERGE_HEAD',
      '.git/rebase-merge/git-rebase-todo',
    ];
    for (const path of paths) {
      await expect(box.agent([{ do: 'write', path, content: 'x\n' }]).fix(fix), path).rejects.toThrow(/Git's own files/);
      rmSync(join(box.runs, 'records'), { recursive: true, force: true });
    }
  });
});

describe('environment names the caller cannot pass', () => {
  it('refuses those that change what the child runs, reads or connects through', () => {
    for (const name of ['HOME', 'PATH', 'TMPDIR', 'LANG', 'NODE_OPTIONS', 'LD_PRELOAD', 'DYLD_INSERT_LIBRARIES', 'HTTP_PROXY', 'HTTPS_PROXY', 'ALL_PROXY', 'NO_PROXY', 'XDG_CONFIG_HOME', 'CLAUDE_CONFIG_DIR']) {
      expect(() => box.agent([], { passEnv: [name] }), name).toThrow(/cannot be passed/);
    }
  });
});

/** A group whose leader has already exited, leaving a member behind. */
async function leaderless(): Promise<{ pgid: number; member: number }> {
  const file = join(box.directory, 'member.pid');
  const leader = spawn('/bin/sh', ['-c', `/bin/sleep 600 >/dev/null 2>&1 & echo $! > ${file}`], { detached: true, stdio: 'ignore' });
  await new Promise((done) => leader.on('exit', done));
  return { pgid: leader.pid!, member: Number(box.read(file)) };
}

describe('processes left behind', () => {
  it('recovery stops a group whose leader has exited', async () => {
    const { pgid, member } = await leaderless();
    const registry = new RunRegistry(join(box.runs, 'records'));
    registry.write({ runId: 'a'.repeat(16), label: 'fix', root: box.root, pid: pgid, identity: 'gone', marker: 'b'.repeat(16), startedAt: Date.now(), state: 'running' });
    expect(alive(member)).toBe(true);
    expect((await registry.recover()).map((r) => r.state)).toEqual(['killed-after-restart']);
    await until(() => !alive(member), 3000);
  });

  it('the watchdog is not fooled by another process with the orchestrator pid', async () => {
    const group = spawn('/bin/sleep', ['600'], { detached: true, stdio: 'ignore' });
    const owner = { pid: process.pid, identity: processIdentity(process.pid) };
    const patient = startWatchdog(owner, group.pid!, 0.2);
    await new Promise((done) => setTimeout(done, 700));
    expect(alive(group.pid!)).toBe(true); // the same process: it keeps waiting
    process.kill(-patient.pid!, 'SIGKILL');
    startWatchdog({ pid: process.pid, identity: 'Mon Jan  1 00:00:00 2001' }, group.pid!, 0.2);
    await new Promise((done) => group.on('exit', done));
  });

  it('keeps the output of an agent that exits at once', async () => {
    const findings = [{ id: 'F', summary: 'x' }];
    const text = { padding: 'p'.repeat(60_000), structured_output: { findings } };
    expect((await box.agent([{ do: 'print', text }]).review()).findings).toEqual(findings);
  });

  it('fails a run whose output is still held by a process it cannot find', async () => {
    const pidFile = join(box.directory, 'holder.pid');
    const agent = box.agent([
      { do: 'orphan', to: pidFile, holdOutput: true, newSession: true, clearEnv: true },
      { do: 'sleep', ms: 500 },
      { do: 'print', text: { findings: [] } },
    ]);
    try {
      await expect(agent.review()).rejects.toThrow(/still holds its output/);
    } finally {
      process.kill(Number(box.read(pidFile)), 'SIGKILL');
    }
  });

  it('kills an escaped descendant that keeps the marker', async () => {
    const pidFile = join(box.directory, 'escaped.pid');
    await box.agent([{ do: 'orphan', to: pidFile, newSession: true }, { do: 'sleep', ms: 500 }, { do: 'print', text: { findings: [] } }]).review();
    await until(() => box.exists(pidFile));
    await until(() => !alive(Number(box.read(pidFile))), 3000);
  });
});

describe('the opt-in verification command', () => {
  it('starts nothing unless the configuration enables the real agent', () => {
    const config = join(box.directory, 'config.json');
    writeFileSync(config, JSON.stringify({ root: box.root }));
    const out = mkdtempSync(join(tmpdir(), 'delivery-s6-cli-'));
    try {
      writeFileSync(join(out, 'package.json'), '{"type":"module"}');
      execFileSync('npx', ['tsc', '-p', 'tsconfig.build.json', '--outDir', out], { stdio: 'pipe' });
      let message = '';
      try {
        execFileSync(process.execPath, [join(out, 'cli', 'agent.js'), 'validate', '--config', config], { stdio: 'pipe' });
      } catch (error) {
        message = String((error as { stderr: Buffer }).stderr);
      }
      expect(message).toContain('enableRealAgent');
    } finally {
      rmSync(out, { recursive: true, force: true });
    }
  }, 60_000);

  it('refuses a data directory inside the working copy', () => {
    const options = { binary: FAKE_AGENT, root: box.root, runsDirectory: box.runs, home: box.home, checks: [] };
    expect(() => contained({ ...options, dataDirectory: join(box.root, '.delivery') })).toThrow(/outside the working copy/);
  });
});
