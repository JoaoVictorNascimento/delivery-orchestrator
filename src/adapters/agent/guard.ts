/**
 * Detects writes to the places an agent must never change: Git's own
 * configuration, hooks, refs and HEAD. The check runs after every agent run; it
 * detects, it does not prevent (the optional sandbox prevents).
 */
import { createHash } from 'node:crypto';
import { lstatSync, readdirSync, readFileSync, readlinkSync } from 'node:fs';
import { isAbsolute, join, resolve } from 'node:path';

const WATCHED_FILES = ['HEAD', 'config', 'config.worktree', 'packed-refs', 'commondir', 'gitdir'];
const WATCHED_DIRECTORIES = ['hooks', 'refs', 'info'];

function walk(path: string, into: string[], label: string): void {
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
    for (const name of readdirSync(path).sort()) walk(join(path, name), into, `${label}/${name}`);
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
    for (const name of WATCHED_FILES) walk(join(path, name), lines, `${label}/${name}`);
    for (const name of WATCHED_DIRECTORIES) walk(join(path, name), lines, `${label}/${name}`);
  }
  return lines.join('\n');
}
