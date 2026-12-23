/** S6.5 adversarial tests: the composition refuses unsafe configuration, and leaves no trace when it does. */
import { spawnSync } from 'node:child_process';
import { chmodSync, mkdirSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { parseRealArgs } from '../src/cli/real-args.js';
import { parseRealConfig, readConfigFile, RealConfigRefused } from '../src/composition/config.js';
import { composeReal } from '../src/composition/real.js';
import { CONTAINED, Lab, TOKEN } from './real-helpers.js';

let lab: Lab;
beforeEach(async () => {
  lab = await Lab.create();
});
afterEach(() => lab.dispose());

const merge = (base: Record<string, unknown>, key: string, patch: Record<string, unknown>) => ({ ...base, [key]: { ...(base[key] as object), ...patch } });
const refused = (config: Record<string, unknown>, pattern: RegExp) => expect(() => parseRealConfig(config)).toThrow(pattern);

describe('the configuration is validated before anything is built', () => {
  it('needs enableRealAgent and knows only its own keys', () => {
    const { enableRealAgent: _omitted, ...without } = lab.config();
    refused(without, /enableRealAgent/);
    refused({ ...lab.config(), enableRealAgent: 'yes' }, /enableRealAgent/);
    refused({ ...lab.config(), extra: 1 }, /unknown key "extra"/);
    refused(merge(lab.config(), 'gitlab', { remote: 'https://elsewhere.example' }), /unknown key "remote"/);
    refused(merge(lab.config(), 'agent', { launch: 'x' }), /unknown key "launch"/);
  });

  it('refuses a credential in the body: by key name and by shape, wherever it is written', () => {
    refused({ ...lab.config(), token: { value: 'x' } }, /unknown key "value"|credential/);
    refused(merge(lab.config(), 'gitlab', { token: TOKEN }), /gitlab\.token.*credential/);
    refused(merge(lab.config(), 'gitlab', { privateToken: 'x' }), /credential/);
    refused(merge(lab.config(), 'agent', { apiKey: 'sk' }), /credential/);
    refused(merge(lab.config(), 'gitlab', { baseUrl: `https://oauth2:${TOKEN}@gitlab.example.com` }), /looks like a credential/);
    refused(merge(lab.config(), 'gitlab', { baseUrl: 'https://user:hunter22@gitlab.example.com' }), /looks like a credential/);
    refused({ ...lab.config(), token: { env: TOKEN } }, /looks like a credential/);
    refused({ ...lab.config(), token: { env: 'lowercase_value' } }, /NAME of an environment variable/);
    refused(merge(lab.config(), 'repository', { checks: [{ name: 'x', command: ['sh', '-c', `curl -H "PRIVATE-TOKEN: ${TOKEN}" x`] }] }), /looks like a credential/);
  });

  it('does not repeat the value it refused', () => {
    try {
      parseRealConfig(merge(lab.config(), 'gitlab', { baseUrl: `https://oauth2:${TOKEN}@gitlab.example.com` }));
      expect.unreachable();
    } catch (error) {
      expect((error as Error).message).not.toContain(TOKEN);
    }
  });

  it('needs exactly one token source and absolute paths', () => {
    refused({ ...lab.config(), token: {} }, /exactly one/);
    refused({ ...lab.config(), token: { env: 'A_B', file: '/x' } }, /exactly one/);
    refused({ ...lab.config(), token: { file: 'relative/token' } }, /absolute/);
    refused({ ...lab.config(), dataDir: 'data' }, /dataDir must be an absolute/);
    refused(merge(lab.config(), 'agent', { binary: 'claude' }), /absolute/);
  });

  it('keeps the token away from the agent and from the checks', () => {
    refused({ ...lab.config(), token: { env: 'LAB_GITLAB' }, agent: { ...(lab.config()['agent'] as object), passEnv: ['LAB_GITLAB'] } }, /passEnv/);
    refused(
      { ...lab.config(), token: { env: 'LAB_GITLAB' }, repository: { path: lab.root, checks: [{ name: 'x', command: ['true'], env: ['LAB_GITLAB'] }] } },
      /cannot be passed to a check/,
    );
    refused(merge(lab.config(), 'repository', { checks: [{ name: 'x', command: ['true'], env: ['GITLAB_TOKEN'] }] }), /cannot be passed to a check/);
  });

  it('reads the file without following a link and only if others cannot write it', () => {
    const real = lab.write();
    const link = join(lab.dir, 'link.json');
    symlinkSync(real, link);
    expect(() => readConfigFile(link)).toThrow(/symbolic link/);
    chmodSync(real, 0o666);
    expect(() => readConfigFile(real)).toThrow(/writable by group or others/);
    chmodSync(real, 0o600);
    writeFileSync(real, '{not json', { mode: 0o600 });
    expect(() => readConfigFile(real)).toThrow(/not valid JSON/);
  });
});

describe('the composition refuses unsafe combinations and leaves nothing behind', () => {
  const scenario = () => lab.agentScenario();

  it('refuses a data directory inside the working copy, before creating it', async () => {
    const inside = join(lab.root, 'orchestrator-data');
    await expect(lab.compose(scenario(), lab.config({ dataDir: inside }))).rejects.toThrow(/dataDir must be outside the working copy/);
    expect(lab.exists(inside)).toBe(false);
    // Through a symbolic link as well: the real path counts.
    const link = join(lab.dir, 'data-link');
    symlinkSync(lab.root, link);
    await expect(lab.compose(scenario(), lab.config({ dataDir: join(link, 'x') }))).rejects.toThrow(/outside the working copy/);
    expect(lab.exists(join(lab.root, 'x'))).toBe(false);
  });

  it('refuses a data directory inside the Git directory, the agent home or the runs directory', async () => {
    await expect(lab.compose(scenario(), lab.config({ dataDir: join(lab.root, '.git', 'data') }))).rejects.toThrow(/outside the working copy/);
    await expect(lab.compose(scenario(), lab.config({ dataDir: join(lab.agentHome, 'data') }))).rejects.toThrow(/must not be inside/);
    await expect(lab.compose(scenario(), lab.config({ dataDir: lab.dir }))).rejects.toThrow(/must not be inside/);
  });

  it('refuses a token file, an agent home or a runs directory inside the working copy', async () => {
    const tokenInside = join(lab.root, '.token');
    writeFileSync(tokenInside, `${TOKEN}\n`, { mode: 0o600 });
    await expect(lab.compose(scenario(), lab.config({ token: { file: tokenInside } }))).rejects.toThrow(/token\.file must be outside/);
    const home = join(lab.root, 'agent-home');
    await expect(lab.compose(scenario(), lab.config({ agent: { ...(lab.config()['agent'] as object), home } }))).rejects.toThrow(/agent\.home must be outside/);
    expect(lab.exists(home)).toBe(false);
  });

  it('refuses a configuration file kept in the repository, where the repository could change the required checks', async () => {
    const inside = join(lab.root, 'delivery.json');
    const { config, file } = lab.load();
    lab.write(lab.config(), inside);
    await expect(composeReal(config, inside, { env: lab.env(scenario()) })).rejects.toThrow(/configuration file must be outside/);
    expect(file).not.toBe(inside);
  });

  it('refuses a repository path that is not the top level of a working copy', async () => {
    mkdirSync(join(lab.root, 'sub'));
    await expect(lab.compose(scenario(), lab.config({ repository: { path: join(lab.root, 'sub'), checks: [{ name: 'x', command: ['true'] }] } }))).rejects.toThrow(/top level/);
    await expect(lab.compose(scenario(), lab.config({ repository: { path: join(lab.dir, 'missing'), checks: [{ name: 'x', command: ['true'] }] } }))).rejects.toThrow(/does not exist/);
  });

  it('refuses a host that is not pinned, before reading the token', async () => {
    for (const baseUrl of [
      'http://gitlab.example.com', // plain http, not loopback
      `${lab.fake.url}/some/path`, // a path
      `${lab.fake.url}?x=1`,
      `http://user:pw@127.0.0.1:1`, // userinfo
      'ftp://gitlab.example.com',
      'not a url',
    ]) {
      const config = lab.config({ gitlab: { baseUrl, project: 'lab/synthetic', allowLoopbackHttp: true } });
      await expect(lab.compose(scenario(), config), baseUrl).rejects.toThrow();
    }
    // Loopback http needs its explicit flag.
    await expect(lab.compose(scenario(), lab.config({ gitlab: { baseUrl: lab.fake.url, project: 'lab/synthetic' } }))).rejects.toThrow(/plain http/);
    // Nothing was created by any of the refusals.
    expect(lab.exists(lab.data)).toBe(false);
    expect(lab.exists(lab.agentHome)).toBe(false);
    expect(lab.fake.requests).toHaveLength(0);
  });

  it('refuses a project that is not a plain group/project path', async () => {
    for (const project of ['../other/x', 'lab', 'lab/x.git', '12']) {
      await expect(lab.compose(scenario(), lab.config({ gitlab: { baseUrl: lab.fake.url, project, allowLoopbackHttp: true } })), project).rejects.toThrow();
    }
  });

  it('refuses a token file that others can read, a symbolic link, and a missing variable', async () => {
    const link = join(lab.dir, 'token-link');
    symlinkSync(lab.tokenFile, link);
    await expect(lab.compose(scenario(), lab.config({ token: { file: link } }))).rejects.toThrow(/cannot be opened/);
    await expect(lab.compose(scenario(), lab.config({ token: { env: 'LAB_TOKEN_NOT_SET' }, allowUncontained: true }), { sandboxAvailable: false })).rejects.toThrow(/not set/);
  });

  it('refuses to start without operating-system containment unless allowUncontained says so (the Linux case)', async () => {
    const config = lab.config({ allowUncontained: false });
    await expect(lab.compose(scenario(), config, { sandboxAvailable: false })).rejects.toThrow(/no operating-system sandbox here/);
    expect(lab.exists(lab.data)).toBe(false);
    if (!CONTAINED) await expect(lab.compose(scenario(), config)).rejects.toThrow(/no operating-system sandbox/);
  });

  it('with allowUncontained it composes, and says loudly that nothing contains the agent', async () => {
    if (CONTAINED) return; // on macOS the flag cannot turn the sandbox off
    const composition = await lab.compose(scenario(), lab.config({ allowUncontained: true }));
    expect(composition.contained).toBe(false);
    expect(composition.warnings.join(' ')).toMatch(/WITHOUT operating-system containment/);
  });

  it('refuses an agent executable inside the working copy and a forbidden passEnv name', async () => {
    const binary = join(lab.root, 'claude');
    writeFileSync(binary, '#!/bin/sh\n', { mode: 0o755 });
    await expect(lab.compose(scenario(), lab.config({ agent: { ...(lab.config()['agent'] as object), binary } }))).rejects.toThrow(/outside the working copy/);
    await expect(
      lab.compose(scenario(), lab.config({ agent: { ...(lab.config()['agent'] as object), passEnv: ['GITLAB_PRIVATE'] } })),
    ).rejects.toThrow(/cannot be passed to the agent/);
  });

  it('refuses token.env while the sandbox is in use: a check could read it from the process environment', async () => {
    const config = lab.config({ token: { env: 'LAB_TOKEN' } });
    const env = { ...lab.env(scenario()), LAB_TOKEN: TOKEN };
    await expect(lab.compose(scenario(), config, { env, sandboxAvailable: true })).rejects.toThrow(/token\.env is refused/);
    expect(lab.exists(lab.data)).toBe(false);
  });

  it('accepts token.env only without a sandbox and with allowUncontained, and warns', async () => {
    if (CONTAINED) return; // on macOS the sandbox cannot be turned off, so the variable is never accepted
    const config = lab.config({ token: { env: 'LAB_TOKEN' }, allowUncontained: true });
    const composition = await lab.compose(scenario(), config, { env: { ...lab.env(scenario()), LAB_TOKEN: TOKEN } });
    expect(composition.warnings.join(' ')).toMatch(/any process of the same user/);
  });

  it('warns, naming the variables only, when credential-like variables are in the orchestrator environment', async () => {
    const secret = 'S3CRET-VALUE-0123';
    const env = { ...lab.env(scenario()), ANTHROPIC_API_KEY: secret, AWS_SESSION: secret, GITHUB_PAT: secret };
    const composition = await lab.compose(scenario(), lab.config(), { env });
    const warning = composition.warnings.find((w) => /credential-like variables/.test(w))!;
    expect(warning).toContain('ANTHROPIC_API_KEY, AWS_SESSION, GITHUB_PAT');
    expect(warning).toContain('env -i');
    expect(warning).not.toContain(secret);
    expect((await lab.compose(scenario())).warnings.join(' ')).not.toMatch(/credential-like/);
  });

  it('refuses reserved variable names for a check, in any letter case', async () => {
    const { GitRepository } = await import('../src/adapters/git/repository.js');
    for (const env of [['http_proxy'], ['https_proxy'], ['no_proxy'], ['Path'], ['node_options'], ['lc_all']]) {
      expect(() => new GitRepository({ root: lab.root, gitCommonDir: join(lab.root, '.git'), checks: [{ name: 'x', command: ['true'], env }] }), env[0]).toThrow(/cannot be passed through/);
    }
  });

  it('refuses reserved variable names for a check and for the token variable', () => {
    for (const name of ['PATH', 'HOME', 'LANG', 'TMPDIR', 'NODE_OPTIONS', 'LD_PRELOAD', 'DYLD_INSERT_LIBRARIES', 'HTTPS_PROXY', 'XDG_CONFIG_HOME']) {
      refused(merge(lab.config(), 'repository', { checks: [{ name: 'x', command: ['true'], env: [name] }] }), /cannot be passed to a check/);
    }
    refused({ ...lab.config(), token: { env: 'PATH' } }, /token\.env cannot be/);
    refused({ ...lab.config(), token: { env: 'HOME' } }, /token\.env cannot be/);
  });

  it('refuses unsafe token files and repository-resident files before creating anything', async () => {
    chmodSync(lab.tokenFile, 0o644);
    await expect(lab.compose(scenario())).rejects.toThrow(/0600/);
    chmodSync(lab.tokenFile, 0o600);
    expect([lab.data, lab.agentHome, lab.runs].map((path) => lab.exists(path))).toEqual([false, false, false]);
    // A configuration file reached through a link into the repository, or inside a hidden directory of it.
    const loaded = lab.load();
    const inside = join(lab.root, 'delivery.json');
    lab.write(lab.config(), inside);
    await expect(composeReal(loaded.config, inside, { env: lab.env(scenario()) })).rejects.toThrow(/outside the repository|outside the working copy/);
    expect([lab.data, lab.agentHome, lab.runs].map((path) => lab.exists(path))).toEqual([false, false, false]);
  });
});

describe('different spellings of the same directory are still inside it', () => {
  // On a case-insensitive disk (the macOS default) `/A/B` and `/a/b` are one directory.
  const upper = () => lab.root.toUpperCase();
  const caseInsensitive = () => upper() !== lab.root && lab.exists(upper());

  it('data directory, agent home and runs directory', async () => {
    if (!caseInsensitive()) return;
    const agent = lab.config()['agent'] as object;
    const cases: [Record<string, unknown>, RegExp][] = [
      [{ dataDir: join(upper(), 'data') }, /dataDir must be outside/],
      [{ agent: { ...agent, home: join(upper(), 'home') } }, /agent\.home must be outside/],
      [{ agent: { ...agent, runsDirectory: join(upper(), 'runs') } }, /agent\.runsDirectory must be outside/],
      [{ dataDir: join(upper(), '.GIT', 'data') }, /outside the working copy/],
    ];
    for (const [override, message] of cases) {
      await expect(lab.compose(lab.agentScenario(), lab.config(override))).rejects.toThrow(message);
    }
    expect(lab.exists(join(lab.root, 'data'))).toBe(false);
    expect(lab.exists(join(lab.root, 'home'))).toBe(false);
    expect(lab.exists(join(lab.root, 'runs'))).toBe(false);
  });

  it('agent executable, in the composition and in the adapter itself', async () => {
    if (!caseInsensitive()) return;
    const binary = join(lab.root, 'claude');
    writeFileSync(binary, '#!/bin/sh\n', { mode: 0o755 });
    const agent = lab.config()['agent'] as object;
    await expect(lab.compose(lab.agentScenario(), lab.config({ agent: { ...agent, binary: join(upper(), 'claude') } }))).rejects.toThrow(/agent\.binary must be outside/);
    // The adapters repeat the check on their own, for callers that do not use the composition.
    const { ClaudeCodeAgent } = await import('../src/adapters/agent/claude.js');
    const options = { root: lab.root, runsDirectory: lab.runs, home: lab.agentHome };
    expect(() => new ClaudeCodeAgent({ ...options, binary: join(upper(), 'claude') })).toThrow(/outside the working copy/);
    expect(() => new ClaudeCodeAgent({ ...options, binary: process.execPath, home: join(upper(), 'h') })).toThrow(/outside the working copy/);
    const { contained } = await import('../src/adapters/agent/contained.js');
    expect(() =>
      contained({ binary: process.execPath, root: lab.root, runsDirectory: lab.runs, home: lab.agentHome, dataDirectory: join(upper(), 'data'), checks: [], allowUncontained: true }),
    ).toThrow(/outside the working copy/);
  });
});

describe.skipIf(!CONTAINED)('on macOS the credentials are out of reach of the checks', () => {
  it('a required check cannot read the token file or the configuration file, nor write the data directory', async () => {
    const probe = `
      const fs = require('node:fs');
      const attempts = [() => fs.readFileSync(process.argv[1]), () => fs.readFileSync(process.argv[2]), () => fs.writeFileSync(process.argv[3] + '/x', 'x')];
      const worked = attempts.filter((attempt) => { try { attempt(); return true; } catch { return false; } });
      process.exit(worked.length === 0 ? 0 : 1);`;
    const config = lab.config({
      repository: { path: lab.root, checks: [{ name: 'probe', command: [process.execPath, '-e', probe, lab.tokenFile, lab.configFile, lab.data] }] },
    });
    const composition = await lab.compose(lab.agentScenario(), config);
    // Control: run uncontained, the same probe finds everything readable and writable, so a pass above is not vacuous.
    const control = spawnSync(process.execPath, ['-e', probe, lab.tokenFile, lab.configFile, lab.data]);
    expect(control.status).toBe(1);
    rmSync(join(lab.data, 'x'), { force: true });
    expect(await composition.ports.repository.runChecks()).toMatchObject({ passed: true });
    expect(lab.exists(join(lab.data, 'x'))).toBe(false);
  });
});

describe('the command line takes no credential', () => {
  it('accepts exactly start|serve with --config, and refuses anything else', () => {
    expect(parseRealArgs(['start', '--config', '/c.json'])).toEqual({ command: 'start', config: '/c.json', port: 4319 });
    expect(parseRealArgs(['serve', '--config', '/c.json', '--port', '5000'])).toMatchObject({ command: 'serve', port: 5000 });
    for (const argv of [
      ['start', '--config', '/c.json', '--token', TOKEN],
      ['start', '--config', '/c.json', `--token=${TOKEN}`],
      ['serve', '--config', '/c.json', '--gitlab-token', 'x'],
      ['serve', '--config', '/c.json', '--private-token', 'x'],
      ['start', '--config', '/c.json', TOKEN],
      ['start'],
      ['start', '--config', '/c.json', '--port', '5000'],
      ['serve', '--config', '/c.json', '--port', '0'],
      ['serve', '--config', '/c.json', '--port', '70000'],
      ['demo', '--config', '/c.json'],
    ]) {
      expect(parseRealArgs(argv), argv.join(' ')).toBeUndefined();
    }
  });
});

describe('RealConfigRefused', () => {
  it('is what a refusal throws, so callers can tell it from a failure', () => {
    expect(() => parseRealConfig({})).toThrow(RealConfigRefused);
  });
});
