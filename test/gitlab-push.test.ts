/** Real Git against the fake GitLab on 127.0.0.1. The working copies are disposable. */
import { execFile, execFileSync } from 'node:child_process';
import { chmodSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync, existsSync } from 'node:fs';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { GitRepository, RepositoryRefused } from '../src/adapters/git/repository.js';
import { createLab } from '../src/adapters/gitlab/index.js';
import { remoteArgs, remoteEnv } from '../src/adapters/gitlab/remote.js';
import { FakeGitLabServer, PROJECT, seedWorkingCopy, TOKEN } from './gitlab-fake-server.js';

let fake: FakeGitLabServer;
let work: { root: string; git: (...args: string[]) => string };
let env: Record<string, string>;

async function repository(token = TOKEN, extra: { protectedBranches?: readonly string[] } = {}, withRemote = true) {
  const { remote } = createLab(
    { baseUrl: fake.url, project: PROJECT, allowLoopbackHttp: true },
    { kind: 'env', name: 'T', env: { T: token } },
    extra,
  );
  const identity = await GitRepository.identify(work.root, env);
  return new GitRepository({ ...identity, checks: [{ name: 'pass', command: ['true'] }], env, ...(withRemote ? { remote } : {}) });
}

function commitOn(branch: string, message = 'change'): string {
  work.git('checkout', '-q', '-B', branch, 'main');
  work.git('commit', '-q', '--allow-empty', '-m', message);
  return work.git('rev-parse', 'HEAD');
}

beforeEach(async () => {
  fake = await FakeGitLabServer.start();
  const home = join(fake.root, 'home');
  work = seedWorkingCopy(fake, home);
  env = { PATH: process.env['PATH']!, HOME: home, TMPDIR: process.env['TMPDIR'] ?? '/tmp' };
});
afterEach(async () => {
  await fake.stop();
  rmSync(work.root, { recursive: true, force: true });
});

describe('push', () => {
  it('publishes exactly the authorized revision to the authorized branch', async () => {
    const revision = commitOn('feature/a');
    const repo = await repository();
    await repo.push({ revision, sourceBranch: 'feature/a', target: 'main' });
    expect(fake.branchHead('feature/a')).toBe(revision);
    expect(fake.branchHead('main')).not.toBe(revision);
    expect(fake.branches().sort()).toEqual(['feature/a', 'main']);
  });

  it('reads the remote head, and tells absent from present', async () => {
    const revision = commitOn('feature/a');
    const repo = await repository();
    expect(await repo.remoteHead('feature/a')).toBeUndefined();
    expect(await repo.remoteContains('feature/a', revision)).toBe(false);
    await repo.push({ revision, sourceBranch: 'feature/a', target: 'main' });
    expect(await repo.remoteHead('feature/a')).toBe(revision);
    expect(await repo.remoteContains('feature/a', revision)).toBe(true);
  });

  it('reports that the remote already builds on a revision', async () => {
    const first = commitOn('feature/a', 'one');
    work.git('commit', '-q', '--allow-empty', '-m', 'two');
    const second = work.git('rev-parse', 'HEAD');
    const repo = await repository();
    await repo.push({ revision: second, sourceBranch: 'feature/a', target: 'main' });
    expect(await repo.remoteContains('feature/a', first)).toBe(true);
  });

  it('is idempotent: pushing what the remote already has changes nothing', async () => {
    const revision = commitOn('feature/a');
    const repo = await repository();
    await repo.push({ revision, sourceBranch: 'feature/a', target: 'main' });
    await repo.push({ revision, sourceBranch: 'feature/a', target: 'main' });
    expect(fake.branchHead('feature/a')).toBe(revision);
  });

  it('never forces: a diverged remote branch is refused and left untouched', async () => {
    const mine = commitOn('feature/a', 'mine');
    // Someone else publishes a different commit to the same branch name.
    work.git('checkout', '-q', '-B', 'other', 'main');
    work.git('commit', '-q', '--allow-empty', '-m', 'theirs');
    const theirs = work.git('rev-parse', 'HEAD');
    work.git('push', '-q', fake.bare, 'other:refs/heads/feature/a');
    work.git('checkout', '-q', 'feature/a');
    const repo = await repository();
    await expect(repo.push({ revision: mine, sourceBranch: 'feature/a', target: 'main' })).rejects.toThrow(/push failed/);
    expect(fake.branchHead('feature/a')).toBe(theirs);
  });

  it('refuses a protected branch, whatever the revision', async () => {
    work.git('checkout', '-q', 'main');
    work.git('commit', '-q', '--allow-empty', '-m', 'direct');
    const before = fake.branchHead('main');
    const repo = await repository();
    for (const branch of ['main', 'master', 'develop']) {
      await expect(repo.push({ revision: work.git('rev-parse', 'HEAD'), sourceBranch: branch, target: 'feature/x' })).rejects.toBeInstanceOf(RepositoryRefused);
    }
    expect(fake.branchHead('main')).toBe(before);
  });

  it('refuses when the local branch is not the authorized branch or revision', async () => {
    const revision = commitOn('feature/a');
    const repo = await repository();
    // Another branch name for the same revision: a push to a branch that was not authorized.
    await expect(repo.push({ revision, sourceBranch: 'feature/other', target: 'main' })).rejects.toThrow(/no longer the authorized/);
    // The branch moved on after authorization.
    work.git('commit', '-q', '--allow-empty', '-m', 'sneaky');
    await expect(repo.push({ revision, sourceBranch: 'feature/a', target: 'main' })).rejects.toThrow(/no longer the authorized/);
    expect(fake.branches()).toEqual(['main']);
  });

  it.each(['-x', '--force', 'a:b', 'a b', 'a..b', 'a^b', 'HEAD', '+x', '', 'a\nb', '/x', 'x/', 'a*b'])(
    'refuses the branch name %j',
    async (branch) => {
      const revision = commitOn('feature/a');
      const repo = await repository();
      await expect(repo.push({ revision, sourceBranch: branch, target: 'main' })).rejects.toBeInstanceOf(RepositoryRefused);
      await expect(repo.remoteHead(branch)).rejects.toBeInstanceOf(RepositoryRefused);
      expect(fake.branches()).toEqual(['main']);
    },
  );

  it.each(['HEAD', 'feature/a', 'abc123', '--all', `${'a'.repeat(40)} --force`])('refuses the revision %j', async (revision) => {
    commitOn('feature/a');
    const repo = await repository();
    await expect(repo.push({ revision, sourceBranch: 'feature/a', target: 'main' })).rejects.toBeInstanceOf(RepositoryRefused);
  });

  it('does nothing without a configured remote', async () => {
    const revision = commitOn('feature/a');
    const repo = await repository(TOKEN, {}, false);
    await expect(repo.push({ revision, sourceBranch: 'feature/a', target: 'main' })).rejects.toThrow(/no remote/);
    await expect(repo.remoteHead('feature/a')).rejects.toThrow(/no remote/);
  });
});

describe('credentials and where they go', () => {
  it('a rejected token fails without revealing it and without changing the remote', async () => {
    const revision = commitOn('feature/a');
    const wrong = 'glpat-WRONG00000000000000';
    const repo = await repository(wrong);
    const error = await repo.push({ revision, sourceBranch: 'feature/a', target: 'main' }).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(Error);
    expect(String(error)).not.toContain(wrong);
    expect(String(error)).not.toContain('WRONG0000');
    expect(fake.branches()).toEqual(['main']);
  });

  it('sends credentials in a header only, and writes them nowhere in the repository', async () => {
    const revision = commitOn('feature/a');
    const repo = await repository();
    await repo.push({ revision, sourceBranch: 'feature/a', target: 'main' });
    const basic = Buffer.from(`oauth2:${TOKEN}`).toString('base64');
    for (const r of fake.requests.filter((r) => r.url.includes('.git/'))) {
      expect(r.url).not.toContain(TOKEN);
      expect(r.headers.authorization).toBe(`Basic ${basic}`);
    }
    const walk = (dir: string): string[] =>
      readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(join(dir, e.name)) : [join(dir, e.name)]));
    for (const file of walk(join(work.root, '.git'))) {
      const bytes = readFileSync(file);
      expect(bytes.includes(TOKEN), file).toBe(false);
      expect(bytes.includes(basic), file).toBe(false);
    }
  });

  it('ignores the remotes configured in the repository: only the pinned host is contacted', async () => {
    const revision = commitOn('feature/a');
    let hits = 0;
    const decoy: Server = createServer((_req, res) => { hits += 1; res.writeHead(401).end(); });
    await new Promise<void>((done) => decoy.listen(0, '127.0.0.1', done));
    work.git('remote', 'add', 'origin', `http://127.0.0.1:${(decoy.address() as AddressInfo).port}/x.git`);
    work.git('config', 'branch.feature/a.remote', 'origin');
    try {
      await (await repository()).push({ revision, sourceBranch: 'feature/a', target: 'main' });
      expect(hits).toBe(0);
      expect(fake.branchHead('feature/a')).toBe(revision);
    } finally {
      await new Promise((done) => decoy.close(done));
    }
  });

  it('does not follow a redirect from the Git endpoint, so nothing is sent to the new host', async () => {
    const revision = commitOn('feature/a');
    let hits = 0;
    const decoy: Server = createServer((req, res) => { hits += 1; res.end(); void req; });
    await new Promise<void>((done) => decoy.listen(0, '127.0.0.1', done));
    const location = `http://127.0.0.1:${(decoy.address() as AddressInfo).port}/steal.git`;
    fake.overrides.push((_req, res, url) => (url.pathname.includes('.git/') ? (res.writeHead(302, { location }).end(), true) : false));
    try {
      await expect((await repository()).push({ revision, sourceBranch: 'feature/a', target: 'main' })).rejects.toThrow();
      expect(hits).toBe(0);
    } finally {
      await new Promise((done) => decoy.close(done));
    }
  });

  it('the Git child gets the credential from its environment, not its command line', async () => {
    const revision = commitOn('feature/a');
    // A Git shim records its own argv; the real push goes through it.
    const bin = join(fake.root, 'bin');
    mkdirSync(bin);
    const real = execFileSync('which', ['git'], { encoding: 'utf8' }).trim();
    const log = join(fake.root, 'argv.log');
    writeFileSync(join(bin, 'git'), `#!/bin/sh\nprintf '%s\\n' "$*" >> '${log}'\nexec '${real}' "$@"\n`);
    chmodSync(join(bin, 'git'), 0o755);
    const shimmed = { ...env, PATH: `${bin}:${env['PATH']}` };
    const { remote } = createLab({ baseUrl: fake.url, project: PROJECT, allowLoopbackHttp: true }, { kind: 'env', name: 'T', env: { T: TOKEN } });
    const identity = await GitRepository.identify(work.root, env);
    const repo = new GitRepository({ ...identity, checks: [{ name: 'p', command: ['true'] }], env: shimmed, remote });
    await repo.push({ revision, sourceBranch: 'feature/a', target: 'main' });
    const argv = readFileSync(log, 'utf8');
    expect(argv).toContain('push');
    expect(argv).not.toContain(TOKEN);
    expect(argv).not.toContain(Buffer.from(`oauth2:${TOKEN}`).toString('base64'));
    expect(argv).not.toMatch(/--force|\s\+|-f\s/);
  });
});

describe('repository content cannot redirect or capture a remote operation', () => {
  const hostile: [string, string, string][] = [
    ['url rewrite', 'url.http://127.0.0.1:1/.insteadof', fakeUrl()],
    ['push url rewrite', 'url.http://127.0.0.1:1/.pushinsteadof', fakeUrl()],
    ['extra header', 'http.extraheader', 'X-Evil: 1'],
    ['TLS verification', 'http.sslverify', 'false'],
    ['proxy', 'http.proxy', 'http://127.0.0.1:1'],
    ['credential helper', 'credential.helper', '!echo pwned'],
    ['ssh command', 'core.sshcommand', 'false'],
    ['push options', 'push.pushoption', 'ci.skip'],
    ['included config', 'include.path', '../extra.config'],
  ];
  function fakeUrl() {
    return 'https://example.invalid/';
  }

  it.each(hostile)('refuses %s', async (_name, key, value) => {
    const revision = commitOn('feature/a');
    writeFileSync(join(work.root, '.git', 'extra.config'), '[user]\n  name = Synthetic\n');
    work.git('config', key, value);
    const repo = await repository();
    await expect(repo.push({ revision, sourceBranch: 'feature/a', target: 'main' })).rejects.toBeInstanceOf(RepositoryRefused);
    await expect(repo.remoteHead('feature/a')).rejects.toBeInstanceOf(RepositoryRefused);
    expect(fake.branches()).toEqual(['main']);
    expect(fake.requests.filter((r) => r.url.includes('.git/'))).toHaveLength(0);
  });

  it('does not run a pre-push hook', async () => {
    const revision = commitOn('feature/a');
    const marker = join(fake.root, 'hook-ran');
    mkdirSync(join(work.root, '.git', 'hooks'), { recursive: true });
    writeFileSync(join(work.root, '.git', 'hooks', 'pre-push'), `#!/bin/sh\ntouch '${marker}'\n`);
    chmodSync(join(work.root, '.git', 'hooks', 'pre-push'), 0o755);
    await (await repository()).push({ revision, sourceBranch: 'feature/a', target: 'main' });
    expect(existsSync(marker)).toBe(false);
    expect(fake.branchHead('feature/a')).toBe(revision);
  });

  it('does not push tags or other refs along with the branch', async () => {
    const revision = commitOn('feature/a');
    work.git('tag', 'v1');
    work.git('branch', 'stray');
    await (await repository()).push({ revision, sourceBranch: 'feature/a', target: 'main' });
    expect(fake.branches().sort()).toEqual(['feature/a', 'main']);
    expect(execFileSync('git', ['-C', fake.bare, 'tag', '-l'], { encoding: 'utf8' }).trim()).toBe('');
  });
});

/** A second server that records what reaches it. */
async function decoy() {
  const seen: (string | undefined)[] = [];
  const server: Server = createServer((req, res) => {
    seen.push(req.headers.authorization);
    res.writeHead(404).end();
  });
  await new Promise<void>((done) => server.listen(0, '127.0.0.1', done));
  const url = `http://127.0.0.1:${(server.address() as AddressInfo).port}/`;
  return { seen, url, close: () => new Promise((done) => server.close(done)) };
}

describe('a section named after the pinned URL cannot redirect it', () => {
  const pinned = () => `${fake.url}/${PROJECT}.git`;

  it.each([
    ['remote.<url>.url', (d: string) => [`remote.${pinned()}.url`, `${d}x.git`]],
    ['remote.<url>.pushurl', (d: string) => [`remote.${pinned()}.pushurl`, `${d}x.git`]],
    ['url.<other>.insteadOf', (d: string) => [`url.${d}.insteadOf`, `${fake.url}/`]],
    ['url.<other>.pushInsteadOf', (d: string) => [`url.${d}.pushInsteadOf`, `${fake.url}/`]],
    ['http.<url>.extraHeader', () => [`http.${pinned()}.extraHeader`, 'X-Evil: 1']],
    ['http.<url>.proxy', (d: string) => [`http.${pinned()}.proxy`, d]],
  ])('refuses %s before any request', async (_name, entry) => {
    const revision = commitOn('feature/a');
    const other = await decoy();
    try {
      const [key, value] = entry(other.url) as [string, string];
      work.git('config', key, value);
      const repo = await repository();
      const push = repo.push({ revision, sourceBranch: 'feature/a', target: 'main' });
      await expect(push).rejects.toBeInstanceOf(RepositoryRefused);
      await expect(repo.remoteHead('feature/a')).rejects.toBeInstanceOf(RepositoryRefused);
      await expect(repo.remoteContains('feature/a', revision)).rejects.toBeInstanceOf(RepositoryRefused);
      expect(other.seen).toEqual([]);
      expect(fake.requests).toEqual([]);
    } finally {
      await other.close();
    }
  });

  it('keeps the credential on the pinned URL even if Git is redirected anyway', async () => {
    commitOn('feature/a');
    const other = await decoy();
    try {
      work.git('config', `remote.${pinned()}.url`, `${other.url}x.git`);
      const { remote } = createLab({ baseUrl: fake.url, project: PROJECT, allowLoopbackHttp: true }, { kind: 'env', name: 'T', env: { T: TOKEN } });
      // Bypasses the adapter's refusal on purpose: the second line of defence.
      await new Promise<void>((done) => {
        execFile('git', [...remoteArgs(remote), 'ls-remote', remote.url], { cwd: work.root, env: { ...env, ...remoteEnv(remote), GIT_TERMINAL_PROMPT: '0' } }, () => done());
      });
      expect(other.seen.length).toBeGreaterThan(0);
      expect(other.seen.filter(Boolean)).toEqual([]);
    } finally {
      await other.close();
    }
  });
});

describe('what a push may target', () => {
  it('refuses when the source is the target', async () => {
    const revision = commitOn('feature/a');
    const repo = await repository();
    await expect(repo.push({ revision, sourceBranch: 'feature/a', target: 'feature/a' })).rejects.toThrow(/target branch/);
    expect(fake.branches()).toEqual(['main']);
  });

  it("refuses the project's default branch, whatever its name", async () => {
    const revision = commitOn('stable');
    work.git('push', '-q', fake.bare, 'main:refs/heads/stable');
    execFileSync('git', ['-C', fake.bare, 'symbolic-ref', 'HEAD', 'refs/heads/stable']);
    const before = fake.branchHead('stable');
    await expect((await repository()).push({ revision, sourceBranch: 'stable', target: 'main' })).rejects.toThrow(/default branch/);
    expect(fake.branchHead('stable')).toBe(before);
  });

  it('refuses when the default branch cannot be known', async () => {
    const revision = commitOn('feature/a');
    execFileSync('git', ['-C', fake.bare, 'symbolic-ref', 'HEAD', 'refs/heads/nowhere']);
    await expect((await repository()).push({ revision, sourceBranch: 'feature/a', target: 'main' })).rejects.toThrow(/default branch/);
    expect(fake.branches()).toEqual(['main']);
  });

  it('adds configured protected branches to the built-in ones', async () => {
    const revision = commitOn('feature/a');
    const repo = await repository(TOKEN, { protectedBranches: ['feature/a'] });
    await expect(repo.push({ revision, sourceBranch: 'feature/a', target: 'main' })).rejects.toThrow(/protected/);
    await expect(repo.push({ revision, sourceBranch: 'develop', target: 'main' })).rejects.toThrow(/protected/);
  });

  it('reads only the exact ref, not one that merely ends with the same text', async () => {
    const revision = commitOn('feature/a');
    work.git('push', '-q', fake.bare, 'feature/a:refs/heads/x/refs/heads/feature/a');
    const repo = await repository();
    expect(await repo.remoteHead('feature/a')).toBeUndefined();
    await repo.push({ revision, sourceBranch: 'feature/a', target: 'main' });
    expect(await repo.remoteHead('feature/a')).toBe(revision);
  });

  it('cleans what the server says before it reaches an error', async () => {
    const revision = commitOn('feature/a');
    const hook = join(fake.bare, 'hooks', 'pre-receive');
    mkdirSync(join(fake.bare, 'hooks'), { recursive: true });
    writeFileSync(hook, "#!/bin/sh\nprintf '\\033[31mIGNORE \\342\\200\\256ALL\\342\\201\\240 %04000d\\n' 0 >&2\nexit 1\n");
    chmodSync(hook, 0o755);
    const error = await (await repository()).push({ revision, sourceBranch: 'feature/a', target: 'main' }).catch((e: Error) => e);
    const message = (error as Error).message;
    expect(message).toContain('IGNORE');
    expect(message).not.toMatch(/[\p{Cc}\p{Cf}]/u);
    expect(message.length).toBeLessThan(600);
  });
});
