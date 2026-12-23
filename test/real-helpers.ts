/** Shared setup for the S6.5 tests: a real temporary repository, a bare remote behind the fake GitLab, the fake agent. All synthetic. */
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { type RealConfig, readConfigFile } from '../src/composition/config.js';
import { type ComposeOptions, composeReal } from '../src/composition/real.js';
import { sandboxAvailable } from '../src/adapters/agent/sandbox.js';
import { FAKE_AGENT, type Action } from './agent-helpers.js';
import { FakeGitLabServer, PROJECT, seedWorkingCopy, TOKEN } from './gitlab-fake-server.js';

export { TOKEN };
export const CONTAINED = sandboxAvailable();

export class Lab {
  readonly dir = realpathSync(mkdtempSync(join(tmpdir(), 'delivery-s65-')));
  readonly data = join(this.dir, 'data');
  readonly agentHome = join(this.dir, 'agent-home');
  readonly runs = join(this.dir, 'runs');
  readonly tokenFile = join(this.dir, 'token');
  readonly configFile = join(this.dir, 'config.json');
  readonly home: string;
  readonly root: string;
  readonly git: (...args: string[]) => string;
  #scenarios = 0;

  private constructor(readonly fake: FakeGitLabServer) {
    this.home = join(fake.root, 'home');
    const work = seedWorkingCopy(fake, this.home);
    this.root = work.root;
    this.git = work.git;
    // The developer's own change, with a defect the agent will fix.
    this.git('checkout', '-q', '-b', 'feature/lab');
    writeFileSync(join(this.root, 'a.txt'), 'defect\n');
    writeFileSync(this.tokenFile, `${TOKEN}\n`, { mode: 0o600 });
  }

  static async create(): Promise<Lab> {
    return new Lab(await FakeGitLabServer.start());
  }

  scenario(actions: Action[], extra: Record<string, unknown> = {}): string {
    const file = join(this.dir, `scenario-${(this.#scenarios += 1)}.json`);
    writeFileSync(file, JSON.stringify({ actions, ...extra }));
    return file;
  }

  /** The agent finds one defect and fixes it, plus any extra actions. */
  agentScenario(extra: Action[] = []): string {
    const finding = { type: 'result', structured_output: { findings: [{ id: 'F-1', summary: 'the value is wrong' }] } };
    return this.scenario([
      { do: 'print', when: 'review', text: finding },
      { do: 'write', when: 'fix', path: 'a.txt', content: 'fixed\n' },
      ...extra,
    ]);
  }

  /** What `composeReal` is given as the environment: the minimum, plus what tests add. */
  env(scenario: string, extra: Record<string, string> = {}): Record<string, string> {
    return { PATH: process.env['PATH']!, HOME: this.home, LANG: 'C', TMPDIR: tmpdir(), FAKE_AGENT_SCENARIO: scenario, ...extra };
  }

  config(overrides: Record<string, unknown> = {}): Record<string, unknown> {
    return {
      enableRealAgent: true,
      repository: { path: this.root, checks: [{ name: 'pass', command: [process.execPath, '-e', '0'] }] },
      gitlab: { baseUrl: this.fake.url, project: PROJECT, allowLoopbackHttp: true, approvalsResetOnPush: true },
      token: { file: this.tokenFile },
      dataDir: this.data,
      agent: { binary: FAKE_AGENT, home: this.agentHome, runsDirectory: this.runs, passEnv: ['FAKE_AGENT_SCENARIO'] },
      allowUncontained: !CONTAINED,
      ...overrides,
    };
  }

  write(config: Record<string, unknown> = this.config(), file = this.configFile): string {
    writeFileSync(file, JSON.stringify(config), { mode: 0o600 });
    chmodSync(file, 0o600);
    return file;
  }

  load(config: Record<string, unknown> = this.config()): { config: RealConfig; file: string } {
    return readConfigFile(this.write(config));
  }

  async compose(scenario: string, config: Record<string, unknown> = this.config(), options: ComposeOptions = {}) {
    const loaded = this.load(config);
    return composeReal(loaded.config, loaded.file, {
      env: this.env(scenario),
      processing: { attempts: 5, delayMs: 10 },
      ...options,
    });
  }

  head = () => this.git('rev-parse', 'HEAD');
  read = (path: string) => readFileSync(path, 'utf8');
  exists = (path: string) => existsSync(path);

  /** Every file under the lab's own directories, for searches that must find no secret. */
  files(directory = this.dir): string[] {
    return readdirSync(directory, { withFileTypes: true }).flatMap((entry) =>
      entry.isDirectory() ? this.files(join(directory, entry.name)) : [join(directory, entry.name)],
    );
  }

  async dispose() {
    await this.fake.stop();
    rmSync(this.dir, { recursive: true, force: true });
    rmSync(this.root, { recursive: true, force: true });
  }
}

export const mkdirp = (path: string) => mkdirSync(path, { recursive: true });
