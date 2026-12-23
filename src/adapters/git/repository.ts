/**
 * RepositoryPort over the Git CLI (ADR-011). Content identity is a tree ID; a
 * commit is built from the authorized tree and the branch moves only from the
 * authorized base. See docs/security/S4_THREAT_MODEL.md.
 */
import { createHash } from 'node:crypto';
import {
  existsSync,
  linkSync,
  lstatSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readlinkSync,
  realpathSync,
  renameSync,
  rmSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, dirname, isAbsolute, join, parse, resolve, sep } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import type { Commit, RepositoryPort, Snapshot } from '../../application/ports.js';
import { RESERVED_ENV } from '../env-names.js';
import { DEFAULT_PROTECTED, isUnsafeRemoteConfig, type RemoteTarget, remoteArgs, remoteEnv, scrub } from '../gitlab/remote.js';
import { clean } from '../gitlab/text.js';
import { type Check, runCheck } from './checks.js';
import { type Env, GitRunner } from './process.js';

/** The repository is not in a state the adapter may act on. Nothing was changed. */
export class RepositoryRefused extends Error {}

export interface RepositoryIdentity {
  /** Canonical top level of the working copy. */
  readonly root: string;
  /** Canonical Git common directory. */
  readonly gitCommonDir: string;
}

export interface GitRepositoryOptions extends RepositoryIdentity {
  /** Required checks. They come from outside the repository. */
  readonly checks: readonly Check[];
  /** The one authorized remote. Without it, nothing touches a network. */
  readonly remote?: RemoteTarget;
  readonly commitMessage?: string;
  readonly checkOutput?: 'ignore' | 'inherit';
  /** The environment to take the allowed variables from. */
  readonly env?: Env;
  /** Fault injection for tests. */
  readonly onStage?: (stage: 'journaled' | 'prepared' | 'ref-updated') => void;
}

export interface Change {
  readonly status: 'added' | 'modified' | 'deleted';
  readonly path: string;
}

interface Context {
  readonly gitDir: string;
  readonly args: readonly string[];
}

interface Head {
  readonly branch: string;
  readonly revision: string;
}

/** Path to "mode object". */
type Entries = ReadonlyMap<string, string>;

const IN_PROGRESS = [
  'MERGE_HEAD',
  'CHERRY_PICK_HEAD',
  'REVERT_HEAD',
  'BISECT_LOG',
  'rebase-merge',
  'rebase-apply',
  'sequencer',
];

const sha256 = (value: string | Buffer): string => createHash('sha256').update(value).digest('hex');

export const repositoryId = ({ root, gitCommonDir }: RepositoryIdentity): string =>
  sha256(`${root}\0${gitCommonDir}`).slice(0, 16);

const records = (output: string): string[] => output.split('\0').filter((record) => record !== '');

/** Device and inode, so that letter case and symlinks do not matter. */
const fileIdentity = (path: string): string | undefined => {
  const stat = statSync(path, { throwIfNoEntry: false });
  return stat && `${stat.dev}:${stat.ino}`;
};

/** Every path the system passes through to open `file`, symbolic links included. */
function pathsVisited(file: string): string[] {
  const absolute = isAbsolute(file) ? file : `${process.cwd()}${sep}${file}`; // keeps ".."
  const visited: string[] = [];
  const pending = absolute.split(sep);
  let at = parse(absolute).root; // never itself a link, so ".." is its parent
  for (let links = 0; pending.length > 0; ) {
    const part = pending.shift()!;
    if (part === '' || part === '.') continue;
    if (part === '..') {
      at = dirname(at);
      continue;
    }
    const next = join(at, part);
    visited.push(next);
    if (!lstatSync(next).isSymbolicLink()) {
      at = next;
      continue;
    }
    if (++links > 40) throw new RepositoryRefused(`too many symbolic links: ${file}`);
    const target = readlinkSync(next);
    if (isAbsolute(target)) at = parse(target).root;
    pending.unshift(...target.split(sep));
  }
  return visited;
}

/** Whether `gitDir` is a registered linked worktree of `common` whose working copy is `root`. */
function pointsBack(gitDir: string, common: string, root: string): boolean {
  if (dirname(gitDir) !== join(common, 'worktrees')) return false;
  try {
    // The path may be relative to the Git directory (worktree.useRelativePaths).
    const back = readFileSync(join(gitDir, 'gitdir'), 'utf8').trim();
    const dot = resolve(gitDir, back);
    // The directory is compared by inode, so another spelling is accepted. Not the
    // file itself: a hard link to it could sit in any directory.
    return basename(dot) === '.git' && fileIdentity(dirname(dot)) === fileIdentity(root);
  } catch {
    return false;
  }
}

/** On a case-insensitive disk such a pair is one file, committed twice. */
function refuseCaseCollisions(tree: Entries, changes: readonly Change[]): void {
  const fold = (path: string) => path.normalize('NFC').toLowerCase();
  const added = new Set(changes.filter((c) => c.status === 'added').map((c) => c.path));
  const seen = new Map<string, string>();
  for (const path of tree.keys()) {
    const other = seen.get(fold(path));
    if (other !== undefined && (added.has(path) || added.has(other))) {
      throw new RepositoryRefused(`file names differ only in case: ${other}, ${path}`);
    }
    seen.set(fold(path), path);
  }
}

function entries(output: string): Entries {
  return new Map(
    records(output).map((record) => {
      const tab = record.indexOf('\t');
      const fields = record.slice(0, tab).split(' ');
      // ls-tree: "mode type object"; ls-files --stage: "mode object stage"
      const isTree = fields[1] === 'blob' || fields[1] === 'commit';
      const [mode, object] = [fields[0]!, fields[isTree ? 2 : 1]!];
      if (!isTree && fields[2] !== '0') throw new RepositoryRefused('the index has unresolved conflicts');
      if (mode === '160000') throw new RepositoryRefused('submodules and nested repositories are not supported');
      return [record.slice(tab + 1), `${mode} ${object}`];
    }),
  );
}

export class GitRepository implements RepositoryPort {
  readonly id: string;
  readonly #options: GitRepositoryOptions;
  readonly #env: Env;
  readonly #git: GitRunner;

  constructor(options: GitRepositoryOptions) {
    if (!isAbsolute(options.root) || !isAbsolute(options.gitCommonDir)) {
      throw new RepositoryRefused('root and gitCommonDir must be absolute paths');
    }
    if (options.checks.length === 0) throw new RepositoryRefused('at least one required check must be configured');
    for (const check of options.checks) {
      if (!check.name || !check.command?.[0]) throw new RepositoryRefused('every check needs a name and a command');
      if (check.env?.some((name) => name.startsWith('GIT_'))) {
        throw new RepositoryRefused(`check ${check.name}: GIT_* variables cannot be passed through`);
      }
      if (check.env?.some((name) => RESERVED_ENV.test(name))) {
        throw new RepositoryRefused(`check ${check.name}: variables that decide what the check runs or reads (PATH, HOME, ...) cannot be passed through`);
      }
    }
    this.#options = options;
    this.#env = options.env ?? process.env;
    this.#git = new GitRunner(this.#env, options.root);
    this.id = repositoryId(options);
  }

  /** The identity of the repository containing `directory`, to write a configuration. */
  static async identify(directory: string, env: Env = process.env): Promise<RepositoryIdentity> {
    const start = realpathSync.native(directory);
    const result = await new GitRunner(env, start).run([
      'rev-parse',
      '--path-format=absolute',
      '--show-toplevel',
      '--git-common-dir',
    ]);
    const [root, gitCommonDir] = result.stdout.split('\n');
    if (result.code !== 0 || !root || !gitCommonDir) throw new RepositoryRefused(`not a working copy: ${directory}`);
    return { root: realpathSync.native(root), gitCommonDir: realpathSync.native(gitCommonDir) };
  }

  /**
   * Whether `file` is stored in, or reached through, a working copy or the Git
   * directory of this repository.
   */
  async contains(file: string): Promise<boolean> {
    const context = await this.#context();
    // The native call follows a link before applying "..", as opening the file does.
    const real = realpathSync.native(file);
    if (statSync(real).nlink > 1) return true; // a hard link may also live inside

    // A worktree moved by hand is no longer listed where it is, but Git still finds the repository.
    const from = ['-C', dirname(real), 'rev-parse', '--path-format=absolute', '--git-common-dir'];
    const found = await this.#git.run(from);
    const common = fileIdentity(this.#options.gitCommonDir);
    if (found.code === 0 && fileIdentity(found.stdout.trimEnd()) === common) return true;

    const listed = (await this.#worktrees(context)).map(({ path }) => path);
    const owned = new Set(
      [this.#options.root, this.#options.gitCommonDir, ...listed].map(fileIdentity).filter((id) => id !== undefined),
    );
    return pathsVisited(file).some((path) => {
      const id = fileIdentity(path);
      return id !== undefined && owned.has(id);
    });
  }

  async #worktrees(context: Context): Promise<{ path: string; branch?: string }[]> {
    const worktrees: { path: string; branch?: string }[] = [];
    for (const line of records(await this.#raw(context, ['worktree', 'list', '--porcelain', '-z']))) {
      if (line.startsWith('worktree ')) worktrees.push({ path: line.slice('worktree '.length) });
      else if (line.startsWith('branch ')) worktrees.at(-1)!.branch = line.slice('branch '.length);
    }
    return worktrees;
  }

  async inspect(): Promise<Snapshot> {
    return (await this.describe()).snapshot;
  }

  /** The snapshot and the files it would commit, for the person who approves it. */
  async describe(): Promise<{ snapshot: Snapshot; changes: readonly Change[] }> {
    const context = await this.#recovered();
    return this.#snapshot(context);
  }

  async runChecks() {
    return this.#asWriter(await this.#context(), async (context) => {
      const before = (await this.#snapshot(context)).snapshot;
      const home = mkdtempSync(join(tmpdir(), 'delivery-check-'));
      let passed = true;
      try {
        for (const check of this.#options.checks) {
          passed = await runCheck(check, {
            root: this.#options.root,
            home,
            env: this.#env,
            output: this.#options.checkOutput ?? 'ignore',
          });
          if (!passed) break;
        }
      } finally {
        rmSync(home, { recursive: true, force: true });
      }
      const after = (await this.#snapshot(await this.#context())).snapshot;
      const unchanged =
        after.contentId === before.contentId &&
        after.baseRevision === before.baseRevision &&
        after.branch === before.branch;
      return { contentId: before.contentId, passed: passed && unchanged };
    });
  }

  async commit(authorized: Snapshot): Promise<Commit | undefined> {
    return this.#asWriter(await this.#context(), async (context) => {
      const { revision: base, branch } = await this.#head(context);
      if (branch !== authorized.branch || base !== authorized.baseRevision) return undefined;
      // Compare without writing first, so a mismatch leaves no objects behind.
      if ((await this.#snapshot(context)).snapshot.contentId !== authorized.contentId) return undefined;

      const author = await this.#author(context);
      return this.#withTree(context, base, 'persist', async ({ tree, baseTree }) => {
        if (tree !== authorized.contentId || tree === baseTree) return undefined;
        const message = this.#options.commitMessage ?? 'chore: publish delivery changes';
        const revision = await this.#output(context, ['commit-tree', tree, '-p', base, '-m', message], author);
        const moved = await this.#moveBranch(context, { branch, base, revision, tree });
        return moved ? { revision, parent: base, contentId: tree, branch } : undefined;
      });
    });
  }

  async head(): Promise<Commit | undefined> {
    const context = await this.#recovered();
    const { revision, branch } = await this.#head(context);
    const [, ...parents] = (await this.#output(context, ['rev-list', '--parents', '-n', '1', revision])).split(' ');
    if (parents.length !== 1) return undefined;
    const contentId = await this.#output(context, ['rev-parse', '--verify', `${revision}^{tree}`]);
    return { revision, parent: parents[0]!, contentId, branch };
  }

  /** Revision of `refs/heads/<branch>` on the authorized remote; undefined only when the branch does not exist. */
  async remoteHead(branch: string): Promise<string | undefined> {
    const remote = this.#remote();
    await this.#checkBranch(branch);
    const context = await this.#context();
    await this.#refuseUnsafeRemoteConfig(context);
    const ref = `refs/heads/${branch}`;
    const result = await this.#git.run(
      [...context.args, ...remoteArgs(remote), 'ls-remote', '--refs', remote.url, ref],
      { env: remoteEnv(remote) },
    );
    // A failure is not "the branch does not exist": the answer is unknown.
    if (result.code !== 0) throw new Error(`cannot read the remote branch: ${scrub(result.stderr, remote)}`);
    // ls-remote patterns match the tail of a name (`refs/heads/x/refs/heads/a`), so only the exact ref counts.
    const matches = result.stdout
      .split('\n')
      .filter((line) => line !== '')
      .map((line) => {
        const match = /^([0-9a-f]{40}|[0-9a-f]{64})\t(.+)$/.exec(line);
        if (!match) throw new Error('unexpected answer from the remote');
        return { revision: match[1]!, ref: match[2]! };
      })
      .filter((entry) => entry.ref === ref);
    if (matches.length > 1) throw new Error('unexpected answer from the remote');
    return matches[0]?.revision;
  }

  async remoteContains(branch: string, revision: string): Promise<boolean> {
    const remoteHead = await this.remoteHead(branch);
    if (remoteHead === undefined) return false;
    if (remoteHead === revision) return true;
    const context = await this.#context();
    // A remote tip we do not have locally cannot be shown to build on `revision`.
    const known = await this.#git.run([...context.args, 'cat-file', '-e', `${remoteHead}^{commit}`]);
    if (known.code !== 0) return false;
    const result = await this.#git.run([...context.args, 'merge-base', '--is-ancestor', revision, remoteHead]);
    if (result.code === 0) return true;
    if (result.code === 1) return false;
    throw new Error(`cannot compare revisions: ${result.stderr.trim()}`);
  }

  /**
   * Publishes exactly `revision` to `refs/heads/<sourceBranch>` on the authorized
   * remote. Never forced, never another branch, and only when the local branch is
   * that revision. The remote is checked afterwards.
   */
  async push({ revision, sourceBranch, target }: { revision: string; sourceBranch: string; target: string }): Promise<void> {
    const remote = this.#remote();
    if (!/^(?:[0-9a-f]{40}|[0-9a-f]{64})$/.test(revision)) throw new RepositoryRefused('push needs a full revision ID');
    await this.#checkBranch(sourceBranch);
    if (sourceBranch === target) throw new RepositoryRefused('the source branch is the target branch; nothing was pushed');
    if ([...DEFAULT_PROTECTED, ...(remote.protectedBranches ?? [])].includes(sourceBranch)) {
      throw new RepositoryRefused(`${sourceBranch} is a protected branch and is never pushed to`);
    }
    await this.#asWriter(await this.#context(), async (context) => {
      await this.#refuseUnsafeRemoteConfig(context);
      const head = await this.#head(context);
      if (head.branch !== sourceBranch || head.revision !== revision) {
        throw new RepositoryRefused('the local branch is no longer the authorized branch and revision; nothing was pushed');
      }
      const defaultBranch = await this.#defaultBranch(context, remote);
      if (defaultBranch === sourceBranch) {
        throw new RepositoryRefused('the source branch is the default branch of the project; nothing was pushed');
      }
      const result = await this.#git.run(
        [
          ...context.args,
          ...remoteArgs(remote),
          'push',
          '--porcelain',
          '--no-verify',
          '--no-follow-tags',
          '--no-recurse-submodules',
          '--no-signed',
          remote.url,
          `${revision}:refs/heads/${sourceBranch}`, // no leading "+": a non-fast-forward is refused
        ],
        { env: remoteEnv(remote) },
      );
      if (result.code !== 0) throw new Error(`git push failed: ${scrub(result.stderr, remote)}`);
    });
    if ((await this.remoteHead(sourceBranch)) !== revision) {
      throw new Error('the remote branch is not at the pushed revision after the push');
    }
  }

  /** What the remote's HEAD points to. Unknown means no push. */
  async #defaultBranch(context: Context, remote: RemoteTarget): Promise<string> {
    const result = await this.#git.run(
      [...context.args, ...remoteArgs(remote), 'ls-remote', '--symref', remote.url, 'HEAD'],
      { env: remoteEnv(remote) },
    );
    if (result.code !== 0) throw new Error(`cannot read the default branch: ${scrub(result.stderr, remote)}`);
    const match = /^ref: refs\/heads\/([^\t\n]+)\tHEAD$/m.exec(result.stdout);
    if (!match) throw new RepositoryRefused('the default branch of the project is unknown; nothing was pushed');
    return match[1]!;
  }

  #remote(): RemoteTarget {
    if (!this.#options.remote) throw new RepositoryRefused('no remote is configured for this repository');
    return this.#options.remote;
  }

  async #checkBranch(branch: string): Promise<void> {
    if (!branch || branch.startsWith('-') || branch.startsWith('+') || branch.startsWith('/') || branch.length > 200) {
      throw new RepositoryRefused('invalid branch name');
    }
    const result = await this.#git.run(['check-ref-format', `refs/heads/${branch}`]);
    if (result.code !== 0 || branch === 'HEAD' || /[\s*?[\\^~:]/.test(branch)) throw new RepositoryRefused('invalid branch name');
  }

  async #refuseUnsafeRemoteConfig(context: Context): Promise<void> {
    // With -z and --show-scope the output alternates: scope, then "key\nvalue".
    const parts = (await this.#raw(context, ['config', '--list', '-z', '--show-scope'])).split('\0');
    for (let i = 0; i + 1 < parts.length; i += 2) {
      if (parts[i] === 'command') continue; // our own -c overrides
      const key = (parts[i + 1]!.split('\n')[0] ?? '').toLowerCase();
      if (isUnsafeRemoteConfig(key)) throw new RepositoryRefused(`repository configuration could redirect a remote operation: ${clean(key)}`);
    }
  }

  // --- identity -------------------------------------------------------------

  /** Verifies repository identity and state. Every operation starts here. */
  async #context(): Promise<Context> {
    const { root, gitCommonDir } = this.#options;
    if (realpathSync(root) !== root) throw new RepositoryRefused(`root is not canonical: ${root}`);
    const found = await this.#git.run([
      'rev-parse',
      '--path-format=absolute',
      '--show-toplevel',
      '--git-dir',
      '--git-common-dir',
    ]);
    if (found.code !== 0) throw new RepositoryRefused(`not a working copy: ${root}: ${found.stderr.trim()}`);
    const [top, gitDir, common] = found.stdout.trimEnd().split('\n').map((path) => realpathSync(path));
    if (top !== root) throw new RepositoryRefused(`root is not the top level of its repository: ${top}`);
    if (common !== gitCommonDir) throw new RepositoryRefused(`unexpected Git common directory: ${common}`);
    if (gitDir === common) {
      // A `.git` file pointing at another working copy's repository would commit into it.
      const dot = join(root, '.git');
      if (!lstatSync(dot).isDirectory() || realpathSync(dot) !== gitDir) {
        throw new RepositoryRefused('the .git of a main working copy must be its own directory');
      }
    } else if (!pointsBack(gitDir!, common!, root)) {
      throw new RepositoryRefused('the worktree Git directory is not registered or belongs to another working copy');
    }
    const context = { gitDir: gitDir!, args: [`--git-dir=${gitDir}`, `--work-tree=${root}`] };
    await this.#refuseUnsafeConfig(context);
    const busy = IN_PROGRESS.find((name) => existsSync(join(context.gitDir, name)));
    if (busy) throw new RepositoryRefused(`another Git operation is in progress (${busy})`);
    return context;
  }

  async #refuseUnsafeConfig(context: Context): Promise<void> {
    for (const record of records(await this.#raw(context, ['config', '--list', '-z']))) {
      const [key = '', value = ''] = record.split('\n');
      const unsafe =
        key.startsWith('filter.') ||
        key.startsWith('hook.') ||
        key === 'core.worktree' ||
        key === 'extensions.partialclone' ||
        /^remote\..*\.(promisor|partialclonefilter)$/.test(key) ||
        (key === 'core.sparsecheckout' && value !== 'false');
      if (unsafe) throw new RepositoryRefused(`unsupported repository configuration: ${key}`);
    }
  }

  /** HEAD for acting on: also refuses a branch that another working copy uses. */
  async #head(context: Context): Promise<Head> {
    const head = await this.#readHead(context);
    // Moving such a branch would leave that copy's index reverting the commit.
    const here = fileIdentity(this.#options.root);
    const shared = (await this.#worktrees(context)).find(
      (worktree) => worktree.branch === `refs/heads/${head.branch}` && fileIdentity(worktree.path) !== here,
    );
    if (shared) throw new RepositoryRefused(`the branch is also checked out in ${shared.path}`);
    return head;
  }

  async #readHead(context: Context): Promise<Head> {
    const ref = await this.#git.run([...context.args, 'symbolic-ref', '-q', 'HEAD']);
    const name = ref.stdout.trim();
    if (ref.code !== 0 || !name.startsWith('refs/heads/')) throw new RepositoryRefused('HEAD is not on a branch');
    const revision = await this.#git.run([...context.args, 'rev-parse', '-q', '--verify', `${name}^{commit}`]);
    if (revision.code !== 0) throw new RepositoryRefused('the branch has no commit yet');
    return { branch: name.slice('refs/heads/'.length), revision: revision.stdout.trim() };
  }

  // --- content --------------------------------------------------------------

  async #snapshot(context: Context): Promise<{ snapshot: Snapshot; changes: readonly Change[] }> {
    const { branch, revision } = await this.#head(context);
    return this.#withTree(context, revision, 'discard', async ({ tree, baseTree, changes }) => ({
      snapshot: { contentId: tree, baseRevision: revision, branch, uncommitted: tree !== baseTree },
      changes,
    }));
  }

  /**
   * Builds the tree of the working copy in a private index. With 'discard' the
   * new objects go to a temporary directory and the repository is not written.
   */
  async #withTree<T>(
    context: Context,
    base: string,
    objects: 'persist' | 'discard',
    use: (built: { tree: string; baseTree: string; changes: readonly Change[] }) => Promise<T>,
  ): Promise<T> {
    const scratch = mkdtempSync(join(tmpdir(), 'delivery-git-'));
    try {
      const env: Record<string, string> = { GIT_INDEX_FILE: join(scratch, 'index') };
      if (objects === 'discard') {
        mkdirSync(join(scratch, 'objects'));
        env['GIT_OBJECT_DIRECTORY'] = join(scratch, 'objects');
        env['GIT_ALTERNATE_OBJECT_DIRECTORIES'] = join(this.#options.gitCommonDir, 'objects');
      }
      const ignore = await this.#userFiles(context);
      await this.#refuseUnsupportedContent(context, ignore);
      const baseEntries = await this.#entries(context, ['ls-tree', '-r', '-z', '--full-tree', base], env);
      await this.#raw(context, ['read-tree', base], env);
      await this.#raw(context, [...ignore, 'add', '-A'], env);
      const tree = await this.#output(context, ['write-tree'], env);
      const candidate = await this.#entries(context, ['ls-tree', '-r', '-z', '--full-tree', tree], env);
      await this.#refuseLosingStaged(context, baseEntries, candidate);
      const baseTree = await this.#output(context, ['rev-parse', '--verify', `${base}^{tree}`]);

      const changes: Change[] = [];
      for (const path of [...new Set([...baseEntries.keys(), ...candidate.keys()])].sort()) {
        const [was, is] = [baseEntries.get(path), candidate.get(path)];
        if (was !== is) changes.push({ status: !was ? 'added' : !is ? 'deleted' : 'modified', path });
      }
      refuseCaseCollisions(candidate, changes);
      return await use({ tree, baseTree, changes });
    } finally {
      rmSync(scratch, { recursive: true, force: true });
    }
  }

  /** The developer's own ignore and attribute files, so content matches what their Git would see. */
  async #userFiles(context: Context): Promise<readonly string[]> {
    const args: string[] = [];
    for (const key of ['core.excludesFile', 'core.attributesFile']) {
      const file = await this.#git.userConfig(context.gitDir, key, 'path');
      if (file === undefined) continue;
      const found = statSync(resolve(this.#options.root, file), { throwIfNoEntry: false });
      if (file !== '' && file !== '/dev/null' && found && !found.isFile()) {
        throw new RepositoryRefused(`${key} is not a regular file: ${file}`);
      }
      args.push('-c', `${key}=${file}`);
    }
    return args;
  }

  /** Runs before anything is added, so nothing in the repository gets executed. */
  async #refuseUnsupportedContent(context: Context, ignore: readonly string[]): Promise<void> {
    const flagged = records(await this.#raw(context, ['ls-files', '-z', '-v'])).find((r) => /^[a-zS] /.test(r));
    if (flagged) throw new RepositoryRefused(`assume-unchanged or skip-worktree is not supported: ${flagged.slice(2)}`);
    const tracked = await this.#entries(context, ['ls-files', '-z', '--stage']);
    const others = records(await this.#raw(context, [...ignore, 'ls-files', '-z', '--others', '--exclude-standard']));
    const nested = others.find((path) => path.endsWith('/'));
    if (nested) throw new RepositoryRefused(`nested repository inside the working copy: ${nested}`);

    const paths = [...tracked.keys(), ...others];
    if (paths.length === 0) return;
    const query = [...ignore, 'check-attr', '-z', '--stdin', 'filter'];
    const attributes = await this.#raw(context, query, {}, `${paths.join('\0')}\0`);
    const fields = attributes.split('\0');
    for (let at = 0; at + 2 < fields.length; at += 3) {
      const value = fields[at + 2];
      if (value !== 'unspecified' && value !== 'unset') {
        throw new RepositoryRefused(`content filters (such as Git LFS) are not supported: ${fields[at]}`);
      }
    }
  }

  /** The commit replaces the index, so it may hold nothing that exists nowhere else (INV-10). */
  async #refuseLosingStaged(context: Context, base: Entries, candidate: Entries): Promise<void> {
    const index = await this.#entries(context, ['ls-files', '-z', '--stage']);
    for (const path of new Set([...index.keys(), ...base.keys()])) {
      const staged = index.get(path);
      if (staged !== base.get(path) && staged !== candidate.get(path)) {
        throw new RepositoryRefused(`staged content differs from both HEAD and the working copy: ${path}`);
      }
    }
  }

  // --- writing --------------------------------------------------------------

  /**
   * Moves the branch from `base` to `revision` and installs the matching index,
   * holding Git's index lock. A journal lets the next run finish after a kill.
   */
  async #moveBranch(
    context: Context,
    to: { branch: string; base: string; revision: string; tree: string },
  ): Promise<boolean> {
    const files = this.#files(context);
    rmSync(files.next, { force: true });
    rmSync(`${files.next}.lock`, { force: true });
    const env = { GIT_INDEX_FILE: files.next };
    await this.#raw(context, ['read-tree', to.revision], env);
    await this.#git.run([...context.args, 'update-index', '-q', '--refresh'], { env });

    const journal = { branch: to.branch, revision: to.revision, index: sha256(readFileSync(files.next)) };
    writeFileSync(`${files.journal}.tmp`, JSON.stringify(journal), { mode: 0o600, flush: true });
    renameSync(`${files.journal}.tmp`, files.journal);
    this.#options.onStage?.('journaled');

    let locked = false;
    let moved = false;
    let installed = false;
    try {
      try {
        linkSync(files.next, files.lock); // atomic, fails if Git holds the lock
        locked = true;
      } catch (error) {
        throw new RepositoryRefused('the index is locked by another Git process', { cause: error });
      }
      this.#options.onStage?.('prepared');
      const now = await this.#head(await this.#context());
      if (now.branch !== to.branch || now.revision !== to.base) return false;
      const baseEntries = await this.#entries(context, ['ls-tree', '-r', '-z', '--full-tree', to.base]);
      const candidate = await this.#entries(context, ['ls-tree', '-r', '-z', '--full-tree', to.tree]);
      await this.#refuseLosingStaged(context, baseEntries, candidate);

      const ref = `refs/heads/${to.branch}`;
      const message = 'delivery-orchestrator: commit';
      const update = await this.#git.run([
        ...context.args,
        'update-ref',
        '--no-deref',
        '-m',
        message,
        ref,
        to.revision,
        to.base,
      ]);
      moved = update.code === 0 || (await this.#output(context, ['rev-parse', '--verify', ref])) === to.revision;
      if (!moved) return false;
      this.#options.onStage?.('ref-updated');
      renameSync(files.lock, files.index);
      installed = true;
      return true;
    } finally {
      // After the branch moved, keep the journal until the index is installed.
      if (!moved || installed) {
        if (locked && !installed) rmSync(files.lock, { force: true });
        rmSync(files.journal, { force: true });
        rmSync(files.next, { force: true });
      }
    }
  }

  /** Finishes or discards an interrupted commit. Only call while holding the writer lock. */
  async #recover(context: Context): Promise<void> {
    const files = this.#files(context);
    if (!existsSync(files.journal)) return;
    let journal: { branch?: string; revision?: string; index?: string } = {};
    try {
      const parsed: unknown = JSON.parse(readFileSync(files.journal, 'utf8'));
      if (typeof parsed === 'object' && parsed !== null) journal = parsed;
    } catch {
      // Unreadable (power loss): ownership of index.lock cannot be proven, so leave it.
    }
    if (existsSync(files.lock) && sha256(readFileSync(files.lock)) === journal.index) {
      // Only finishes what was already done, so a branch shared since then does not matter.
      const head = await this.#readHead(context);
      if (head.branch === journal.branch && head.revision === journal.revision) renameSync(files.lock, files.index);
      else rmSync(files.lock);
    }
    rmSync(files.journal, { force: true });
    rmSync(files.next, { force: true });
  }

  async #recovered(): Promise<Context> {
    const context = await this.#context();
    if (existsSync(this.#files(context).journal)) await this.#asWriter(context, async () => {});
    return context;
  }

  /** One managed writer per Git common directory (INV-04). The OS releases it on exit. */
  async #asWriter<T>(context: Context, work: (context: Context) => Promise<T>): Promise<T> {
    const path = join(this.#options.gitCommonDir, 'delivery-orchestrator.lock');
    if (lstatSync(path, { throwIfNoEntry: false })?.isFile() === false) {
      throw new RepositoryRefused(`the writer lock is not a regular file: ${path}`);
    }
    const lock = new DatabaseSync(path);
    try {
      try {
        lock.exec('BEGIN EXCLUSIVE');
      } catch (error) {
        throw new RepositoryRefused('another writer is working in this repository', { cause: error });
      }
      await this.#recover(context);
      return await work(context);
    } finally {
      lock.close();
    }
  }

  #files({ gitDir }: Context) {
    return {
      index: join(gitDir, 'index'),
      lock: join(gitDir, 'index.lock'),
      next: join(gitDir, 'delivery-orchestrator.index'),
      journal: join(gitDir, 'delivery-orchestrator.journal'),
    };
  }

  async #author(context: Context): Promise<Record<string, string>> {
    const name = await this.#git.userConfig(context.gitDir, 'user.name');
    const email = await this.#git.userConfig(context.gitDir, 'user.email');
    if (!name || !email) throw new RepositoryRefused('user.name and user.email must be configured to commit');
    return { GIT_AUTHOR_NAME: name, GIT_AUTHOR_EMAIL: email, GIT_COMMITTER_NAME: name, GIT_COMMITTER_EMAIL: email };
  }

  // --- running Git ----------------------------------------------------------

  async #raw(
    context: Context,
    args: readonly string[],
    env: Record<string, string> = {},
    input?: string,
  ): Promise<string> {
    const result = await this.#git.run([...context.args, ...args], { env, ...(input === undefined ? {} : { input }) });
    if (result.code !== 0) throw new Error(`git ${args.join(' ')} failed: ${result.stderr.trim()}`);
    return result.stdout;
  }

  async #output(context: Context, args: readonly string[], env?: Record<string, string>): Promise<string> {
    return (await this.#raw(context, args, env)).trim();
  }

  async #entries(context: Context, args: readonly string[], env?: Record<string, string>): Promise<Entries> {
    const output = await this.#raw(context, args, env);
    if (output.includes('�')) throw new RepositoryRefused('file names that are not valid UTF-8 are not supported');
    return entries(output);
  }
}
