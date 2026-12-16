/**
 * Every repository here is disposable, created under a temporary directory with
 * an isolated HOME. Nothing contacts a network remote.
 */
import { execFileSync, spawnSync } from 'node:child_process';
import {
  chmodSync,
  cpSync,
  existsSync,
  linkSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  realpathSync,
  renameSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createFakeWorld, FakeGitLab, type FakeRepository, MemoryStore } from '../src/adapters/fake/fakes.js';
import { GitRepository, type GitRepositoryOptions, RepositoryRefused } from '../src/adapters/git/repository.js';
import { Delivery } from '../src/application/orchestrator.js';
import type { Ports, RepositoryPort } from '../src/application/ports.js';

const PROJECT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const PASS = { name: 'pass', command: ['true'] };

let sandbox: string;
let env: Record<string, string>;

beforeEach(() => {
  sandbox = realpathSync(mkdtempSync(join(tmpdir(), 'delivery-s4-')));
  mkdirSync(join(sandbox, 'home'));
  writeFileSync(join(sandbox, 'home', '.gitconfig'), '[user]\n  name = Synthetic\n  email = synthetic@example.invalid\n');
  env = { PATH: process.env['PATH']!, HOME: join(sandbox, 'home'), TMPDIR: tmpdir() };
});
afterEach(() => rmSync(sandbox, { recursive: true, force: true }));

/** Fixture Git, isolated from the developer's configuration. */
function git(cwd: string, ...args: string[]): string {
  return execFileSync('git', args, {
    cwd,
    env: { ...env, GIT_CONFIG_NOSYSTEM: '1' },
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe'],
  }).trim();
}

const write = (root: string, path: string, content: string) => {
  mkdirSync(dirname(join(root, path)), { recursive: true });
  writeFileSync(join(root, path), content);
};

function script(path: string, body: string): string {
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, `#!/bin/sh\n${body}\n`);
  chmodSync(path, 0o755);
  return path;
}

/** A repository with one commit on a feature branch and one uncommitted change. */
function createRepository(name = 'repo'): string {
  const root = join(sandbox, name);
  mkdirSync(root);
  git(root, 'init', '-q', '-b', 'feature/synthetic');
  write(root, 'app.txt', 'one\n');
  write(root, '.gitignore', 'ignored/\n');
  git(root, 'add', '-A');
  git(root, 'commit', '-q', '-m', 'base');
  write(root, 'app.txt', 'two\n');
  return root;
}

async function open(root: string, extra: Partial<GitRepositoryOptions> = {}): Promise<GitRepository> {
  const identity = await GitRepository.identify(root, env);
  return new GitRepository({ ...identity, checks: [PASS], env, ...extra });
}

/** Everything the adapter must not change when it refuses. */
const state = (root: string) => ({
  head: git(root, 'rev-parse', 'HEAD'),
  refs: git(root, 'for-each-ref'),
  index: git(root, 'ls-files', '--stage'),
  status: git(root, 'status', '--porcelain'),
});

const objects = (root: string) => git(root, 'count-objects', '-v');

describe('inspect, validate and commit', () => {
  it('commits exactly the inspected content on the inspected base', async () => {
    const root = createRepository();
    write(root, 'new/file.txt', 'new\n');
    write(root, 'ignored/secret.txt', 'never\n');
    symlinkSync('/etc/hosts', join(root, 'link'));
    const repository = await open(root);
    const base = git(root, 'rev-parse', 'HEAD');

    const { snapshot, changes } = await repository.describe();
    expect(snapshot).toMatchObject({ baseRevision: base, branch: 'feature/synthetic', uncommitted: true });
    expect(changes.map((c) => `${c.status} ${c.path}`)).toEqual([
      'modified app.txt',
      'added link',
      'added new/file.txt',
    ]);
    expect(await repository.runChecks()).toEqual({ contentId: snapshot.contentId, passed: true });

    const commit = (await repository.commit(snapshot))!;
    expect(commit).toMatchObject({ parent: base, contentId: snapshot.contentId, branch: 'feature/synthetic' });
    expect(git(root, 'rev-parse', 'HEAD')).toBe(commit.revision);
    expect(git(root, 'rev-parse', 'HEAD^{tree}')).toBe(snapshot.contentId);
    expect(git(root, 'status', '--porcelain')).toBe('');
    expect(git(root, 'cat-file', '-p', 'HEAD:link')).toBe('/etc/hosts'); // the link, not its target
    expect(git(root, 'log', '-1', '--format=%an <%ae>')).toBe('Synthetic <synthetic@example.invalid>');
    expect(await repository.head()).toEqual(commit);
    expect((await repository.inspect()).uncommitted).toBe(false);
  });

  it('does not write to the repository while inspecting and validating', async () => {
    const root = createRepository();
    write(root, 'new.txt', 'new\n');
    const before = { ...state(root), objects: objects(root) };
    const repository = await open(root);
    await repository.inspect();
    await repository.runChecks();
    expect({ ...state(root), objects: objects(root) }).toEqual(before);
  });

  it('accepts changes already staged, and deletions', async () => {
    const root = createRepository();
    git(root, 'add', 'app.txt');
    rmSync(join(root, '.gitignore'));
    const repository = await open(root);
    const commit = await repository.commit(await repository.inspect());
    expect(commit).toBeDefined();
    expect(git(root, 'status', '--porcelain')).toBe('');
  });

  it('refuses to lose partially staged content', async () => {
    const root = createRepository();
    git(root, 'add', 'app.txt');
    write(root, 'app.txt', 'three\n');
    const before = state(root);
    await expect((await open(root)).inspect()).rejects.toThrow('staged content');
    expect(state(root)).toEqual(before);
  });

  it('requires explicit checks', async () => {
    const root = createRepository();
    await expect(open(root, { checks: [] })).rejects.toThrow('at least one required check');
  });

  it.each([
    ['a failing command', { name: 'fail', command: ['false'] }],
    ['a missing command', { name: 'missing', command: ['no-such-program'] }],
    ['a timeout', { name: 'slow', command: ['sleep', '30'], timeoutMs: 100 }],
    ['a check that edits the content', { name: 'edit', command: ['sh', '-c', 'echo x >> app.txt'] }],
    ['a check that commits', { name: 'commit', command: ['sh', '-c', 'git -c user.name=a -c user.email=a@b commit -qam x'] }],
  ])('does not pass with %s', async (_, check) => {
    const repository = await open(createRepository(), { checks: [PASS, check] });
    expect((await repository.runChecks()).passed).toBe(false);
  });

  it('stops processes a check leaves behind', async () => {
    const root = createRepository();
    const marker = join(sandbox, 'late');
    const repository = await open(root, {
      checks: [{ name: 'background', command: ['sh', '-c', `(sleep 1; echo x > ${marker}) & exit 0`] }],
    });
    expect((await repository.runChecks()).passed).toBe(true);
    await new Promise((done) => setTimeout(done, 1500));
    expect(existsSync(marker)).toBe(false);
  });
});

describe('repository identity', () => {
  const options = (identity: { root: string; gitCommonDir: string }) =>
    new GitRepository({ ...identity, checks: [PASS], env });

  it('refuses another common directory, a subdirectory and a symlinked root', async () => {
    const root = createRepository();
    const other = createRepository('other');
    mkdirSync(join(root, 'sub'));
    symlinkSync(root, join(sandbox, 'alias'));
    const gitCommonDir = join(root, '.git');
    for (const [identity, reason] of [
      [{ root, gitCommonDir: join(other, '.git') }, 'common directory'],
      [{ root: join(root, 'sub'), gitCommonDir }, 'not the top level'],
      [{ root: join(sandbox, 'alias'), gitCommonDir }, 'not canonical'],
    ] as const) {
      await expect(options(identity).inspect()).rejects.toThrow(reason);
    }
  });

  it('refuses a root whose .git was redirected to another repository', async () => {
    const root = createRepository();
    const other = createRepository('other');
    const repository = await open(root);
    const authorized = await repository.inspect();
    const before = state(other);
    renameSync(join(root, '.git'), join(sandbox, 'moved'));
    writeFileSync(join(root, '.git'), `gitdir: ${join(other, '.git')}\n`);
    await expect(repository.commit(authorized)).rejects.toThrow(RepositoryRefused);
    expect(state(other)).toEqual(before);
  });

  it('refuses a nested repository inside the working copy', async () => {
    const root = createRepository();
    const nested = join(root, 'vendor');
    mkdirSync(nested);
    git(nested, 'init', '-q');
    write(nested, 'a.txt', 'a\n');
    git(nested, 'add', '-A');
    git(nested, 'commit', '-q', '-m', 'nested');
    await expect((await open(root)).inspect()).rejects.toThrow('nested repository');
  });

  it('refuses submodules', async () => {
    const root = createRepository();
    git(root, 'update-index', '--add', '--cacheinfo', `160000,${git(root, 'rev-parse', 'HEAD')},module`);
    await expect((await open(root)).inspect()).rejects.toThrow('submodules');
  });

  it('commits in a linked worktree without touching the main one', async () => {
    const main = createRepository();
    const linked = join(sandbox, 'linked');
    git(main, 'worktree', 'add', '-q', '-b', 'feature/linked', linked);
    write(linked, 'app.txt', 'linked\n');
    const before = state(main);
    const repository = await open(linked);
    const authorized = await repository.inspect();
    expect(authorized.branch).toBe('feature/linked');
    expect(repository.id).not.toBe((await open(main)).id);
    expect(await (await open(main)).commit(authorized)).toBeUndefined();
    expect(await repository.commit(authorized)).toBeDefined();
    expect(git(linked, 'status', '--porcelain')).toBe('');
    expect(state(main)).toMatchObject({ head: before.head, index: before.index, status: before.status });
  });

  it('refuses a directory that borrows the .git file of a linked worktree', async () => {
    const main = createRepository();
    const linked = join(sandbox, 'linked');
    git(main, 'worktree', 'add', '-q', '-b', 'feature/linked', linked);
    const impostor = join(sandbox, 'impostor');
    mkdirSync(impostor);
    cpSync(join(linked, '.git'), join(impostor, '.git'));
    const repository = options({ root: impostor, gitCommonDir: join(main, '.git') });
    await expect(repository.inspect()).rejects.toThrow('another working copy');
  });

  it.each([
    ['a detached HEAD', (root: string) => git(root, 'checkout', '-q', '--detach'), 'not on a branch'],
    ['a merge in progress', (root: string) => write(root, '.git/MERGE_HEAD', git(root, 'rev-parse', 'HEAD')), 'in progress'],
    ['skip-worktree', (root: string) => git(root, 'update-index', '--skip-worktree', '.gitignore'), 'skip-worktree'],
    ['assume-unchanged', (root: string) => git(root, 'update-index', '--assume-unchanged', 'app.txt'), 'assume-unchanged'],
    ['sparse checkout', (root: string) => git(root, 'config', 'core.sparseCheckout', 'true'), 'sparsecheckout'],
    ['a partial clone', (root: string) => git(root, 'config', 'extensions.partialClone', 'origin'), 'partialclone'],
    ['a redirected work tree', (root: string) => git(root, 'config', 'core.worktree', sandbox), ''],
  ])('refuses %s', async (_, arrange, reason) => {
    const root = createRepository();
    const repository = await open(root);
    arrange(root);
    await expect(repository.inspect()).rejects.toThrow(reason);
  });
});

describe('findings of the independent review', () => {
  it('refuses a directory whose .git file borrows another main repository', async () => {
    const root = createRepository();
    const twin = join(sandbox, 'twin');
    mkdirSync(twin);
    write(twin, '.git', `gitdir: ${join(root, '.git')}\n`);
    write(twin, 'app.txt', 'twin\n');
    const before = state(root);
    const repository = new GitRepository({ root: twin, gitCommonDir: join(root, '.git'), checks: [PASS], env });
    await expect(repository.inspect()).rejects.toThrow('its own directory');
    expect(state(root)).toEqual(before);
  });

  it('recognizes its own files through links, other worktrees and moved ones', async () => {
    const main = createRepository();
    const linked = join(sandbox, 'linked');
    git(main, 'worktree', 'add', '-q', '-b', 'feature/linked', linked);
    git(main, 'worktree', 'add', '-q', '-b', 'feature/moved', join(sandbox, 'before-move'));
    renameSync(join(sandbox, 'before-move'), join(sandbox, 'after-move'));
    const repository = await open(linked);
    write(main, 'config.json', '{}');
    write(main, 'sub/.keep', '');
    write(sandbox, 'outside/config.json', '{}'); // decoy for the ".." case
    write(sandbox, 'after-move/config.json', '{}');
    symlinkSync(join(sandbox, 'outside', 'config.json'), join(linked, 'out.json'));
    symlinkSync(main, join(sandbox, 'alias'));
    symlinkSync(join(main, 'sub'), join(sandbox, 'outside', 'link'));
    symlinkSync(join(sandbox, 'outside', 'config.json'), join(main, 'chosen.json'));
    symlinkSync(join(main, 'chosen.json'), join(sandbox, 'outside', 'hop.json'));
    symlinkSync('../../outside', join(main, 'sub', 'away'));
    symlinkSync(join(main, 'sub', 'away'), join(sandbox, 'outside', 'hop-dir'));
    const inside = [
      join(main, 'config.json'),
      join(linked, 'out.json'), // stored outside, but the repository chooses where it points
      join(sandbox, 'alias', 'config.json'),
      `${sandbox}/outside/link/../config.json`, // opens main/config.json
      join(sandbox, 'after-move', 'config.json'),
      join(main, '.git', 'config'),
      join(sandbox, 'outside', 'hop.json'), // passes through a link the repository owns
      join(sandbox, 'outside', 'hop-dir', 'config.json'),
    ];
    if (existsSync(join(sandbox, 'REPO'))) inside.push(join(sandbox, 'REPO', 'config.json')); // case-insensitive disk
    for (const path of inside) expect(await repository.contains(path), path).toBe(true);
    expect(await repository.contains(join(sandbox, 'outside', 'config.json'))).toBe(false);

    write(main, 'shared.json', '{}');
    linkSync(join(main, 'shared.json'), join(sandbox, 'hard.json'));
    expect(await repository.contains(join(sandbox, 'hard.json'))).toBe(true);
  });

  /** A directory that claims to be a worktree of `victim` without being registered. */
  function forgeWorktree(victim: string, gitDir: string, twin: string) {
    write(gitDir, 'commondir', `${join(victim, '.git')}\n`);
    write(gitDir, 'gitdir', `${join(twin, '.git')}\n`);
    write(gitDir, 'HEAD', 'ref: refs/heads/feature/synthetic\n');
  }

  it('refuses a forged, unregistered worktree', async () => {
    const victim = createRepository();
    const twin = join(sandbox, 'twin');
    mkdirSync(twin);
    forgeWorktree(victim, join(twin, '.git'), twin);
    const before = state(victim);
    const repository = new GitRepository({ root: twin, gitCommonDir: join(victim, '.git'), checks: [PASS], env });
    await expect(repository.inspect()).rejects.toThrow('not registered');
    expect(state(victim)).toEqual(before);
  });

  it('never moves a branch that another working copy has checked out', async () => {
    const main = createRepository();
    const second = join(sandbox, 'second');
    git(main, 'worktree', 'add', '-q', '-f', second, 'feature/synthetic');
    write(second, 'app.txt', 'second\n');
    const before = state(main);
    await expect((await open(second)).inspect()).rejects.toThrow('also checked out');
    await expect((await open(main)).inspect()).rejects.toThrow('also checked out');

    // Registered by hand, so only the branch check can refuse it.
    const twin = join(sandbox, 'twin');
    git(main, 'worktree', 'remove', '--force', second);
    forgeWorktree(main, join(main, '.git', 'worktrees', 'twin'), twin);
    write(twin, '.git', `gitdir: ${join(main, '.git', 'worktrees', 'twin')}\n`);
    const repository = new GitRepository({ root: twin, gitCommonDir: join(main, '.git'), checks: [PASS], env });
    await expect(repository.inspect()).rejects.toThrow('also checked out');
    expect(state(main)).toEqual(before);
  });

  // Git records and reads relative worktree paths from 2.48.
  const [major = 0, minor = 0] = execFileSync('git', ['--version'], { encoding: 'utf8' }).split(' ')[2]!.split('.').map(Number);

  it.skipIf(major === 2 && minor < 48)('accepts a linked worktree recorded with a relative path', async () => {
    const main = createRepository();
    const linked = join(sandbox, 'linked');
    git(main, 'worktree', 'add', '-q', '-b', 'feature/linked', linked);
    // What `git worktree add --relative-paths` records.
    write(main, '.git/worktrees/linked/gitdir', '../../../../linked/.git\n');
    write(linked, 'app.txt', 'linked\n');
    const repository = await open(linked);
    expect(await repository.commit(await repository.inspect())).toBeDefined();
  });

  it('accepts a worktree registered under another spelling of its path', async () => {
    const main = createRepository();
    const linked = join(sandbox, 'linked');
    git(main, 'worktree', 'add', '-q', '-b', 'feature/linked', linked);
    symlinkSync(sandbox, join(sandbox, 'other-name'));
    write(main, '.git/worktrees/linked/gitdir', `${join(sandbox, 'other-name', 'linked', '.git')}\n`);
    await expect((await open(linked)).inspect()).resolves.toBeDefined();
  });

  it('refuses a hard link to the .git file of a linked worktree', async () => {
    const main = createRepository();
    const linked = join(sandbox, 'linked');
    git(main, 'worktree', 'add', '-q', '-b', 'feature/linked', linked);
    const impostor = join(sandbox, 'impostor');
    mkdirSync(impostor);
    linkSync(join(linked, '.git'), join(impostor, '.git'));
    const repository = new GitRepository({ root: impostor, gitCommonDir: join(main, '.git'), checks: [PASS], env });
    await expect(repository.inspect()).rejects.toThrow('another working copy');
  });

  it('finishes an interrupted commit even if the branch was shared since', async () => {
    const root = createRepository();
    const repository = await open(root, {
      onStage: (stage) => {
        if (stage === 'ref-updated') throw new Error('stopped');
      },
    });
    await expect(repository.commit(await repository.inspect())).rejects.toThrow('stopped');
    git(root, 'worktree', 'add', '-q', '-f', join(sandbox, 'second'), 'feature/synthetic');

    await expect((await open(root)).inspect()).rejects.toThrow('also checked out');
    expect(existsSync(join(root, '.git', 'index.lock'))).toBe(false);
    expect(git(root, 'status', '--porcelain')).toBe('');
  });

  it('accepts an empty ignore file setting, as Git does', async () => {
    const root = createRepository();
    git(root, 'config', 'core.excludesFile', '');
    await expect((await open(root)).inspect()).resolves.toBeDefined();
  });

  it('refuses to inspect when the developer configuration cannot be read', async () => {
    const root = createRepository();
    writeFileSync(join(env['HOME']!, '.gitconfig'), '[broken\n', { flag: 'a' });
    await expect((await open(root)).inspect()).rejects.toThrow('cannot read the Git configuration');
  });

  it('refuses a configuration-defined hook', async () => {
    const root = createRepository();
    git(root, 'config', 'hook.evil.command', 'false');
    await expect((await open(root)).inspect()).rejects.toThrow('hook.evil');
  });

  it('refuses a filter attribute set in the developer attribute file', async () => {
    const root = createRepository();
    write(sandbox, 'attributes', '*.txt filter=lfs\n');
    writeFileSync(join(env['HOME']!, '.gitconfig'), `[core]\n  attributesFile = ${join(sandbox, 'attributes')}\n`, { flag: 'a' });
    await expect((await open(root)).inspect()).rejects.toThrow('content filters');
  });

  it('refuses an ignore file that would block forever', async () => {
    const root = createRepository();
    execFileSync('mkfifo', [join(sandbox, 'fifo')]);
    git(root, 'config', 'core.excludesFile', join(sandbox, 'fifo'));
    await expect((await open(root)).inspect()).rejects.toThrow('not a regular file');
  });

  it('refuses names that differ only in case', async () => {
    const root = createRepository();
    git(root, 'config', 'core.ignorecase', 'false');
    // A case-insensitive disk shows one file under two names; elsewhere make two files.
    if (existsSync(join(root, 'APP.TXT'))) renameSync(join(root, 'app.txt'), join(root, 'App.txt'));
    else write(root, 'App.txt', 'two\n');
    await expect((await open(root)).inspect()).rejects.toThrow('differ only in case');
  });

  it.each(['', '{"branch":', 'null'])('survives an unreadable journal and leaves an unknown lock', async (content) => {
    const root = createRepository();
    write(root, '.git/delivery-orchestrator.journal', content);
    write(root, '.git/index.lock', 'held');
    await (await open(root)).inspect();
    expect(existsSync(join(root, '.git', 'delivery-orchestrator.journal'))).toBe(false);
    expect(readFileSync(join(root, '.git', 'index.lock'), 'utf8')).toBe('held');
  });

  it('never removes an index lock that Git holds, whatever the journal says', async () => {
    const root = createRepository();
    write(root, '.git/delivery-orchestrator.journal', '{"branch":"feature/synthetic","revision":"x","index":"y"}');
    write(root, '.git/index.lock', 'held');
    await (await open(root)).inspect();
    expect(readFileSync(join(root, '.git', 'index.lock'), 'utf8')).toBe('held');
  });
});

describe('stale authorization', () => {
  const arrange = async () => {
    const root = createRepository();
    const repository = await open(root);
    return { root, repository, authorized: await repository.inspect() };
  };

  it.each([
    ['the content changed', (root: string) => write(root, 'app.txt', 'changed\n')],
    ['a file appeared', (root: string) => write(root, 'extra.txt', 'x\n')],
    ['someone committed', (root: string) => git(root, 'commit', '-q', '--allow-empty', '-m', 'theirs')],
    ['the branch was switched', (root: string) => git(root, 'switch', '-q', '-c', 'other')],
  ])('changes nothing when %s after inspect', async (_, change) => {
    const { root, repository, authorized } = await arrange();
    change(root);
    const before = { ...state(root), objects: objects(root) };
    expect(await repository.commit(authorized)).toBeUndefined();
    expect({ ...state(root), objects: objects(root) }).toEqual(before);
  });

  it('commits the authorized tree even if a file changes during the commit', async () => {
    const root = createRepository();
    const repository = await open(root, { onStage: (stage) => stage === 'prepared' && write(root, 'app.txt', 'late\n') });
    const authorized = await repository.inspect();
    const commit = await repository.commit(authorized);
    expect(commit?.contentId).toBe(authorized.contentId);
    expect(git(root, 'show', 'HEAD:app.txt')).toBe('two');
    expect(git(root, 'status', '--porcelain')).toBe('M app.txt'); // the late edit is still there
  });

  it('changes nothing when the branch moves right before it is updated', async () => {
    const root = createRepository();
    const theirs = () => {
      const tree = git(root, 'rev-parse', 'HEAD^{tree}');
      const commit = git(root, 'commit-tree', tree, '-p', 'HEAD', '-m', 'theirs');
      git(root, 'update-ref', 'HEAD', commit);
    };
    const repository = await open(root, { onStage: (stage) => stage === 'prepared' && theirs() });
    expect(await repository.commit(await repository.inspect())).toBeUndefined();
    expect(git(root, 'log', '-1', '--format=%s')).toBe('theirs');
    expect(existsSync(join(root, '.git', 'index.lock'))).toBe(false);
    expect(readFileSync(join(root, 'app.txt'), 'utf8')).toBe('two\n');
  });

  it('does not steal an index lock held by Git', async () => {
    const { root, repository, authorized } = await arrange();
    write(root, '.git/index.lock', 'held');
    const before = git(root, 'rev-parse', 'HEAD');
    await expect(repository.commit(authorized)).rejects.toThrow('locked');
    expect(git(root, 'rev-parse', 'HEAD')).toBe(before);
    expect(readFileSync(join(root, '.git', 'index.lock'), 'utf8')).toBe('held');
  });
});

describe('hostile repository and environment', () => {
  it('runs no hook, fsmonitor or signing program', async () => {
    const root = createRepository();
    const marker = join(sandbox, 'executed');
    const evil = script(join(sandbox, 'evil.sh'), `echo "$0" >> ${marker}\nexit 1`);
    for (const hook of [
      'pre-commit',
      'prepare-commit-msg',
      'commit-msg',
      'post-commit',
      'reference-transaction',
      'post-index-change',
    ]) {
      script(join(root, '.git', 'hooks', hook), `echo ${hook} >> ${marker}\nexit 1`);
    }
    for (const [key, value] of [
      ['core.hooksPath', join(root, '.git', 'hooks')],
      ['core.fsmonitor', evil],
      ['commit.gpgSign', 'true'],
      ['gpg.program', evil],
      ['diff.external', evil],
      ['core.pager', evil],
    ] as const) {
      git(root, 'config', key, value);
    }
    rmSync(marker, { force: true }); // `git config` itself ran nothing we care about

    const repository = await open(root);
    const authorized = await repository.inspect();
    await repository.runChecks();
    expect(await repository.commit(authorized)).toBeDefined();
    expect(existsSync(marker)).toBe(false);
  });

  it.each(['clean', 'process'])('refuses a configured %s filter without running it', async (kind) => {
    const root = createRepository();
    const marker = join(sandbox, 'executed');
    git(root, 'config', `filter.evil.${kind}`, script(join(sandbox, 'evil.sh'), `touch ${marker}\ncat`));
    write(root, '.gitattributes', '*.txt filter=evil\n');
    await expect((await open(root)).inspect()).rejects.toThrow('filter.evil');
    expect(existsSync(marker)).toBe(false);
  });

  it('refuses a filter reached through an included configuration file', async () => {
    const root = createRepository();
    write(sandbox, 'included', '[filter "evil"]\n  clean = false\n');
    git(root, 'config', 'include.path', join(sandbox, 'included'));
    await expect((await open(root)).inspect()).rejects.toThrow('filter.evil');
  });

  it('refuses a filter attribute instead of committing unfiltered content', async () => {
    const root = createRepository();
    write(root, '.gitattributes', '*.bin filter=lfs\n');
    write(root, 'large.bin', 'data\n');
    await expect((await open(root)).inspect()).rejects.toThrow('content filters');
  });

  it('ignores Git variables, global hooks and a planted git binary', async () => {
    const root = createRepository();
    const other = createRepository('other');
    const marker = join(sandbox, 'executed');
    script(join(root, 'ignored', 'bin', 'git'), `touch ${marker}\nexit 1`);
    script(join(sandbox, 'global-hooks', 'reference-transaction'), `touch ${marker}`);
    writeFileSync(join(env['HOME']!, '.gitconfig'), `[core]\n  hooksPath = ${join(sandbox, 'global-hooks')}\n`, { flag: 'a' });
    const hostile = {
      ...env,
      PATH: `${join(root, 'ignored', 'bin')}:.:${env['PATH']}`,
      GIT_DIR: join(other, '.git'),
      GIT_WORK_TREE: other,
      GIT_INDEX_FILE: join(other, '.git', 'index'),
      GIT_COMMON_DIR: join(other, '.git'),
      GIT_OBJECT_DIRECTORY: join(other, '.git', 'objects'),
      GIT_CONFIG_COUNT: '1',
      GIT_CONFIG_KEY_0: 'core.worktree',
      GIT_CONFIG_VALUE_0: other,
      GIT_AUTHOR_NAME: 'Mallory',
    };
    const before = state(other);
    const saved = { ...process.env };
    Object.assign(process.env, hostile);
    try {
      const identity = await GitRepository.identify(root);
      expect(identity.root).toBe(root);
      const repository = new GitRepository({ ...identity, checks: [PASS] });
      expect(await repository.commit(await repository.inspect())).toBeDefined();
    } finally {
      for (const key of Object.keys(process.env)) if (!(key in saved)) delete process.env[key];
      Object.assign(process.env, saved);
    }
    expect(existsSync(marker)).toBe(false);
    expect(state(other)).toEqual(before);
    expect(git(root, 'log', '-1', '--format=%an')).toBe('Synthetic');
  });

  it('gives checks no parent secrets, Git variables or home directory', async () => {
    const root = createRepository();
    const dump = join(sandbox, 'env.txt');
    const repository = await open(root, {
      env: { ...env, API_TOKEN: 'synthetic-secret', SSH_AUTH_SOCK: '/tmp/agent', GIT_DIR: '/x', ALLOWED: 'yes' },
      checks: [{ name: 'env', command: ['sh', '-c', `env > ${dump}`], env: ['ALLOWED'] }],
    });
    await repository.runChecks();
    const seen = readFileSync(dump, 'utf8');
    expect(seen).toContain('ALLOWED=yes');
    expect(seen).not.toMatch(/API_TOKEN|SSH_AUTH_SOCK|GIT_DIR/);
    expect(seen).not.toContain(`HOME=${env['HOME']}`);
    await expect(open(root, { checks: [{ ...PASS, env: ['GIT_DIR'] }] })).rejects.toThrow('GIT_*');
  });

  it('applies the developer global ignore file', async () => {
    const root = createRepository();
    write(sandbox, 'global-ignore', 'secret.env\n');
    writeFileSync(join(env['HOME']!, '.gitconfig'), `[core]\n  excludesFile = ${join(sandbox, 'global-ignore')}\n`, { flag: 'a' });
    write(root, 'secret.env', 'x\n');
    const { changes } = await (await open(root)).describe();
    expect(changes.map((c) => c.path)).toEqual(['app.txt']);
  });

  it('has no remote operations without a configured remote', async () => {
    const repository: RepositoryPort = await open(createRepository());
    await expect(repository.push({ revision: 'x', sourceBranch: 'y', target: 'z' })).rejects.toThrow('no remote is configured');
    await expect(repository.remoteContains('y', 'x')).rejects.toThrow('no remote is configured');
  });
});

describe('AC-10: one writer per Git common directory', () => {
  it('refuses a second writer, also from a linked worktree', async () => {
    const main = createRepository();
    const linked = join(sandbox, 'linked');
    git(main, 'worktree', 'add', '-q', '-b', 'feature/linked', linked);
    write(linked, 'app.txt', 'linked\n');
    const release = join(sandbox, 'release');
    const slow = { name: 'wait', command: ['sh', '-c', `while [ ! -e ${release} ]; do sleep 0.05; done`] };
    const holder = await open(main, { checks: [slow] });
    const other = await open(linked);
    const authorized = await other.inspect();
    const before = git(linked, 'rev-parse', 'HEAD');

    const holding = holder.runChecks();
    await new Promise((done) => setTimeout(done, 300));
    await expect(other.commit(authorized)).rejects.toThrow('another writer');
    expect(git(linked, 'rev-parse', 'HEAD')).toBe(before);
    writeFileSync(release, '');
    expect((await holding).passed).toBe(true);
    expect(await other.commit(authorized)).toBeDefined();
  });

  it('commits once when two writers race for the same authorization', async () => {
    const root = createRepository();
    const [first, second] = [await open(root), await open(root)];
    const authorized = await first.inspect();
    const results = await Promise.allSettled([first.commit(authorized), second.commit(authorized)]);
    const commits = results.flatMap((r) => (r.status === 'fulfilled' && r.value ? [r.value] : []));
    expect(commits).toHaveLength(1);
    expect(git(root, 'rev-list', '--count', 'HEAD')).toBe('2');
  });
});

/** The real adapter with an in-memory stand-in for the remote, which S5 provides. */
function withFakeRemote(git: GitRepository) {
  const remote: Record<string, string> = {};
  const pushed: string[] = [];
  const port: RepositoryPort = {
    id: git.id,
    inspect: () => git.inspect(),
    runChecks: () => git.runChecks(),
    commit: (authorized) => git.commit(authorized),
    head: () => git.head(),
    remoteHead: async (branch) => remote[branch],
    remoteContains: async (branch, revision) => remote[branch] === revision,
    push: async ({ revision, sourceBranch }) => {
      remote[sourceBranch] = revision;
      pushed.push(revision);
    },
  };
  return { port, remote, pushed };
}

function world(repository: GitRepository, store = new MemoryStore()) {
  const fake = createFakeWorld(store);
  const remote = withFakeRemote(repository);
  const ports: Ports = {
    ...fake.ports,
    repository: remote.port,
    gitlab: new FakeGitLab(remote as unknown as FakeRepository),
  };
  return { ports, store, remote, open: () => new Delivery('D-1', 'P-1', ports) };
}

const requestId = (delivery: Delivery) => delivery.view().pendingRequest!.id;

describe('delivery over a real repository', () => {
  it('AC-01 (local part): reviews, validates and commits the developer content', async () => {
    const root = createRepository();
    const { open: openDelivery, remote } = world(await open(root));
    const delivery = openDelivery();
    await delivery.start();
    await delivery.selectTarget(requestId(delivery), 'main');
    expect(delivery.view().state).toBe('Monitoring');
    expect(remote.pushed).toEqual([git(root, 'rev-parse', 'HEAD')]);
    expect(git(root, 'status', '--porcelain')).toBe('');
  });

  it('binds a delivery saved before repositories were identified', async () => {
    const root = createRepository();
    const run = world(await open(root));
    await run.open().start();
    const stored = run.store.load('D-1')!;
    const { repositoryId, ...legacy } = stored.record as { repositoryId: string };
    expect(repositoryId).toBeDefined();
    run.store.save('D-1', stored.version, legacy);

    const delivery = run.open();
    await delivery.selectTarget(requestId(delivery), 'main');
    expect(delivery.view().state).toBe('Monitoring');
    expect(run.store.load('D-1')!.record).toMatchObject({ repositoryId: run.ports.repository.id });
  });

  it('blocks instead of acting on another repository after a restart', async () => {
    const store = new MemoryStore();
    const first = world(await open(createRepository()), store);
    const delivery = first.open();
    await delivery.start();
    const other = createRepository('other');
    const second = world(await open(other), store);
    const before = state(other);
    const reopened = second.open();
    await reopened.selectTarget(requestId(reopened), 'main');
    expect(reopened.view().state).toBe('Blocked');
    expect(reopened.view().reason).toContain('another repository');
    expect(state(other)).toEqual(before);
  });
});

describe('kill during commit', () => {
  let built: string;
  beforeAll(() => {
    built = realpathSync(mkdtempSync(join(tmpdir(), 'delivery-dist-')));
    const tsc = join(PROJECT, 'node_modules', '.bin', 'tsc');
    execFileSync(tsc, ['-p', join(PROJECT, 'tsconfig.build.json'), '--outDir', built]);
    writeFileSync(join(built, 'package.json'), '{"type":"module"}');
  }, 60_000);
  afterAll(() => rmSync(built, { recursive: true, force: true }));

  /** Commits in a separate process that is killed with SIGKILL at `stage`. */
  async function killedCommit(repository: GitRepository, root: string, stage: string) {
    const authorized = await repository.inspect();
    const module = pathToFileURL(join(built, 'adapters', 'git', 'repository.js')).href;
    const code = `
      const { GitRepository } = await import(${JSON.stringify(module)});
      const identity = await GitRepository.identify(${JSON.stringify(root)});
      const repository = new GitRepository({ ...identity, checks: [{ name: 'pass', command: ['true'] }],
        onStage: (stage) => stage === ${JSON.stringify(stage)} && process.kill(process.pid, 'SIGKILL') });
      await repository.commit(${JSON.stringify(authorized)});`;
    const child = spawnSync(process.execPath, ['--input-type=module', '-e', code], { env });
    expect(child.signal).toBe('SIGKILL');
    expect(existsSync(join(root, '.git', 'index.lock'))).toBe(stage !== 'journaled');
    return authorized;
  }

  it.each(['journaled', 'prepared'])('at "%s", before the branch moves: the next commit succeeds', async (stage) => {
    const root = createRepository();
    const repository = await open(root);
    const base = git(root, 'rev-parse', 'HEAD');
    const authorized = await killedCommit(repository, root, stage);
    expect(git(root, 'rev-parse', 'HEAD')).toBe(base);

    const commit = await repository.commit(authorized);
    expect(commit?.parent).toBe(base);
    expect(git(root, 'status', '--porcelain')).toBe('');
    expect(existsSync(join(root, '.git', 'index.lock'))).toBe(false);
  });

  it('during the checks: the writer lock is released with the process', async () => {
    const root = createRepository();
    const module = pathToFileURL(join(built, 'adapters', 'git', 'repository.js')).href;
    const code = `
      const { GitRepository } = await import(${JSON.stringify(module)});
      const identity = await GitRepository.identify(${JSON.stringify(root)});
      const checks = [{ name: 'kill', command: ['sh', '-c', 'kill -9 $PPID'] }];
      await new GitRepository({ ...identity, checks }).runChecks();`;
    expect(spawnSync(process.execPath, ['--input-type=module', '-e', code], { env }).signal).toBe('SIGKILL');
    const repository = await open(root);
    expect(await repository.commit(await repository.inspect())).toBeDefined();
  });

  it('after the branch moved: reconcile adopts the commit and makes no second one', async () => {
    const root = createRepository();
    const repository = await open(root);
    const run = world(repository);
    const delivery = run.open();
    await delivery.start();

    // The delivery's own commit happens in a process that dies after moving the branch.
    const commit = run.ports.repository.commit;
    run.ports.repository.commit = async () => {
      await killedCommit(repository, root, 'ref-updated');
      throw new Error('killed');
    };
    await expect(delivery.selectTarget(requestId(delivery), 'main')).rejects.toThrow('killed');
    run.ports.repository.commit = commit;

    await delivery.reconcile();
    expect(delivery.view().state).toBe('Monitoring');
    expect(git(root, 'rev-list', '--count', 'HEAD')).toBe('2');
    expect(run.remote.pushed).toEqual([git(root, 'rev-parse', 'HEAD')]);
    expect(git(root, 'status', '--porcelain')).toBe('');
    expect(existsSync(join(root, '.git', 'index.lock'))).toBe(false);
  });
});

describe('local CLI', () => {
  it('refuses a configuration stored inside the repository', async () => {
    const root = createRepository();
    const identity = await GitRepository.identify(root, env);
    write(root, 'delivery.json', JSON.stringify({ ...identity, checks: [PASS] }));
    const built = realpathSync(mkdtempSync(join(sandbox, 'dist-')));
    execFileSync(join(PROJECT, 'node_modules', '.bin', 'tsc'), ['-p', join(PROJECT, 'tsconfig.build.json'), '--outDir', built]);
    writeFileSync(join(built, 'package.json'), '{"type":"module"}');
    const cli = (...args: string[]) =>
      spawnSync(process.execPath, [join(built, 'cli', 'local.js'), ...args], { env, encoding: 'utf8' });

    expect(cli('inspect', '--config', join(root, 'delivery.json')).stderr).toContain('outside the repository');
    const config = join(sandbox, 'delivery.json');
    renameSync(join(root, 'delivery.json'), config);
    const { snapshot } = JSON.parse(cli('inspect', '--config', config).stdout);
    const args = ['--content', snapshot.contentId, '--base', snapshot.baseRevision, '--branch', snapshot.branch];
    const done = cli('commit', '--config', config, ...args, '--message', 'feat: synthetic');
    expect(done.status).toBe(0);
    expect(git(root, 'log', '-1', '--format=%s')).toBe('feat: synthetic');
    expect(cli('commit', '--config', config, ...args).status).toBe(1);
  }, 60_000);
});
