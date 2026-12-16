/**
 * Detects writes to the places an agent must never change: Git's own
 * configuration, hooks, refs and HEAD. The check runs after every agent run; it
 * detects, it does not prevent (the optional sandbox prevents).
 */
import { createHash } from 'node:crypto';
import { lstatSync, readdirSync, readFileSync, readlinkSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { isAbsolute, join, resolve } from 'node:path';

/** Configuration, what HEAD and refs point at, borrowed objects and unfinished operations. */
const WATCHED = [
  'HEAD', 'config', 'config.worktree', 'packed-refs', 'commondir', 'gitdir', 'shallow',
  'hooks', 'refs', 'info', 'objects/info/alternates', 'objects/info/http-alternates',
  'MERGE_HEAD', 'MERGE_MSG', 'CHERRY_PICK_HEAD', 'REVERT_HEAD', 'ORIG_HEAD', 'AUTO_MERGE', 'BISECT_LOG',
  'rebase-merge', 'rebase-apply', 'sequencer',
];
/** Of each other linked worktree: what decides where it points and what it runs. */
const WATCHED_PER_WORKTREE = ['HEAD', 'commondir', 'gitdir', 'config.worktree'];
/** Submodule Git directories are watched whole, except their object stores and indexes. */
const SKIPPED_IN_MODULES = new Set(['objects', 'index', 'logs']);

function walk(path: string, into: string[], label: string, skip: ReadonlySet<string> = new Set()): void {
  let stat;
  try {
    stat = lstatSync(path);
  } catch {
    into.push(`${label}: absent`);
    return;
  }
  if (stat.isSymbolicLink()) into.push(`${label}: link ${readlinkSync(path)}`);
  else if (stat.isDirectory()) {
    into.push(`${label}: directory`);
    for (const name of readdirSync(path).sort()) if (!skip.has(name)) walk(join(path, name), into, `${label}/${name}`, skip);
  } else if (stat.isFile()) {
    into.push(`${label}: ${stat.mode & 0o111 ? 'x' : '-'} ${createHash('sha256').update(readFileSync(path)).digest('hex')}`);
  } else into.push(`${label}: special`);
}

function gitDirectories(root: string): { label: string; path: string }[] {
  const entry = join(root, '.git');
  const directories = [{ label: 'git', path: entry }];
  try {
    if (lstatSync(entry).isFile()) {
      // A linked worktree: ".git" names its own directory, which names the shared one.
      const target = /^gitdir: (.+)$/m.exec(readFileSync(entry, 'utf8'))?.[1]?.trim();
      if (target) {
        const own = isAbsolute(target) ? target : resolve(root, target);
        directories.push({ label: 'worktree-git', path: own });
        const common = readFileSync(join(own, 'commondir'), 'utf8').trim();
        directories.push({ label: 'common-git', path: isAbsolute(common) ? common : resolve(own, common) });
      }
    }
  } catch {
    // unreadable pointers are reported by the fingerprint itself
  }
  return directories;
}

/** A description of everything the guard watches. Equal text means nothing watched changed. */
export function gitFingerprint(root: string): string {
  const lines: string[] = [];
  try {
    const stat = lstatSync(join(root, '.git'));
    lines.push(`.git is ${stat.isDirectory() ? 'a directory' : stat.isFile() ? 'a file' : 'something else'}`);
    if (stat.isFile()) lines.push(readFileSync(join(root, '.git'), 'utf8'));
  } catch {
    lines.push('.git is absent');
  }
  for (const { label, path } of gitDirectories(root)) {
    for (const name of WATCHED) walk(join(path, name), lines, `${label}/${name}`);
    walk(join(path, 'modules'), lines, `${label}/modules`, SKIPPED_IN_MODULES);
    let worktrees: string[] = [];
    try {
      worktrees = readdirSync(join(path, 'worktrees')).sort();
    } catch {
      // none
    }
    for (const worktree of worktrees) {
      for (const name of WATCHED_PER_WORKTREE) walk(join(path, 'worktrees', worktree, name), lines, `${label}/worktrees/${worktree}/${name}`);
    }
  }
  return lines.join('\n');
}

/**
 * The state of Git's files before an agent run, kept on disk until a comparison
 * after the run succeeds. A run that is killed, or an orchestrator that dies,
 * leaves it behind, so the next look still compares with the state from before
 * the agent, never with whatever the agent left.
 */
export class GitBaseline {
  readonly file: string;

  constructor(
    directory: string,
    private readonly root: string,
  ) {
    this.file = join(directory, `git-baseline-${createHash('sha256').update(root).digest('hex').slice(0, 16)}.txt`);
  }

  /** Throws while the files differ from a baseline still pending; forgets it once they match. */
  check(): void {
    const pending = this.#pending();
    if (pending === undefined) return;
    if (gitFingerprint(this.root) !== pending) {
      throw new Error(
        `the agent changed Git's own files (config, hooks, refs or HEAD); restore them, or after inspecting them remove ${this.file}`,
      );
    }
    rmSync(this.file, { force: true });
  }

  /** Before a run: an unresolved difference stops it, otherwise the current state is recorded. */
  begin(): void {
    this.check();
    const temporary = `${this.file}.tmp`;
    writeFileSync(temporary, gitFingerprint(this.root), { mode: 0o600 });
    renameSync(temporary, this.file);
  }

  #pending(): string | undefined {
    try {
      return readFileSync(this.file, 'utf8');
    } catch (error) {
      // Only absence means there is nothing to compare with.
      if ((error as NodeJS.ErrnoException).code === 'ENOENT') return undefined;
      throw error;
    }
  }
}
