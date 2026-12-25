/**
 * Operating-system containment for macOS (Seatbelt, `sandbox-exec`), for the
 * agent and for the checks that run code the agent edited. Writes are limited to
 * the working copy and the listed directories, `.git` is read-only, chosen paths
 * cannot be read, and the usual ways of asking another process to act are
 * denied. It is not complete containment and exists on macOS only; what it does
 * not restrict is listed in docs/security/S6_THREAT_MODEL.md.
 */
import { existsSync, mkdirSync, readdirSync, realpathSync, writeFileSync } from 'node:fs';
import { dirname, join, sep } from 'node:path';

export interface SandboxPolicy {
  /** The working copy: writable, except `.git`. */
  readonly root: string;
  /** Other writable directories (a HOME and a temporary directory). */
  readonly writable: readonly string[];
  /** Existing paths that can be neither read nor written, such as the data directory. */
  readonly hidden: readonly string[];
  /** Paths inside a writable directory that stay read-only, with everything below them. */
  readonly readOnly?: readonly string[];
  /** Directories that cannot be renamed or removed, although their content may change. */
  readonly pinned?: readonly string[];
  /** 'none' denies all network use. */
  readonly network?: 'all' | 'none';
  /** Loopback ports that cannot be connected to, such as the control center's. */
  readonly deniedLocalPorts?: readonly number[];
}

export const SANDBOX_EXEC = '/usr/bin/sandbox-exec';
export const sandboxAvailable = (): boolean => process.platform === 'darwin' && existsSync(SANDBOX_EXEC);

/** SBPL string literal, of the real path as far as it exists. */
function literal(path: string): string {
  const real = existsSync(path) ? realpathSync(path) : join(realpathSync(dirname(path)), path.slice(dirname(path).length + 1));
  if (/["\\\x00-\x1f]/.test(real)) throw new Error(`path cannot be used in a sandbox profile: ${real}`);
  return `"${real}"`;
}

export function seatbeltProfile(policy: SandboxPolicy): string {
  const subpaths = (paths: readonly string[]) => paths.map((path) => `(subpath ${literal(path)})`).join(' ');
  const { hidden, readOnly = [], pinned = [], deniedLocalPorts = [] } = policy;
  // The last matching rule wins.
  return [
    '(version 1)',
    '(allow default)',
    '(deny file-write*)',
    `(allow file-write* ${subpaths([policy.root, ...policy.writable])} (literal "/dev/null") (literal "/dev/tty") (subpath "/dev/fd"))`,
    `(deny file-write* (subpath ${literal(join(policy.root, '.git'))}))`,
    readOnly.length > 0 ? `(deny file-write* ${subpaths(readOnly)})` : '',
    pinned.length > 0 ? `(deny file-write* ${pinned.map((path) => `(literal ${literal(path)})`).join(' ')})` : '',
    hidden.length > 0 ? `(deny file-read* file-write* ${subpaths(hidden)})` : '',
    // Other processes: no opening applications, Apple events, launchd jobs or signals to outsiders.
    '(deny lsopen)',
    '(deny appleevent-send)',
    '(deny process-exec* (literal "/bin/launchctl") (literal "/usr/bin/osascript") (literal "/usr/bin/open"))',
    '(deny signal)',
    '(allow signal (target same-sandbox))',
    policy.network === 'none' ? '(deny network*)' : '',
    ...deniedLocalPorts.map((port) => {
      if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error(`not a port: ${port}`);
      return `(deny network-outbound (remote ip "localhost:${port}"))`;
    }),
  ]
    .filter(Boolean)
    .join('\n');
}

/**
 * The settings, hooks and instructions in an agent home, which would change what
 * a later run does. They are created first, so that no other spelling of the
 * name can create them on a case-insensitive disk.
 */
export function agentHomeProtection(home: string): { readOnly: string[]; pinned: string[] } {
  const config = join(home, '.claude');
  const directories = ['hooks', 'commands', 'agents', 'skills', 'plugins'].map((name) => join(config, name));
  for (const directory of [config, ...directories]) mkdirSync(directory, { recursive: true, mode: 0o700 });
  const files = [
    ['settings.json', '{}\n'],
    ['settings.local.json', '{}\n'],
    ['CLAUDE.md', ''],
  ].map(([name, content]) => {
    const file = join(config, name!);
    if (!existsSync(file)) writeFileSync(file, content!, { mode: 0o600 });
    return file;
  });
  return { readOnly: [...files, ...directories], pinned: [config] };
}

/** Where a developer's logins and browser sessions usually live on macOS. */
const SECRETS = [
  '.ssh', '.aws', '.gnupg', '.netrc', '.npmrc', '.docker', '.git-credentials', '.config/git/credentials',
  '.config/gh', '.config/gcloud', '.claude', '.claude.json', '.zsh_history', '.bash_history',
  'Library/Keychains', 'Library/Cookies', 'Library/Safari', 'Library/Containers', 'Library/Group Containers',
  'Library/Application Support/Google', 'Library/Application Support/Firefox', 'Library/Application Support/BraveSoftware',
  'Library/Application Support/Microsoft Edge', 'Library/Application Support/Arc', 'Library/Application Support/Claude',
  // Logins of other coding agents and tools (S7.0). Each is skipped when it is the agent's own home or binary.
  '.codex', '.cursor', '.gemini', '.config/opencode', '.config/github-copilot', '.config/glab-cli',
  '.kube', '.azure', '.pypirc', '.cargo/credentials.toml',
  'Library/Application Support/Cursor', 'Library/Application Support/Code', 'Library/Application Support/Codex',
];

/** Whether `path` is exactly one of the listed directories of this home. */
export const isLoginDirectory = (home: string, path: string): boolean =>
  SECRETS.some((name) => existsSync(join(home, name)) && realpathSync.native(join(home, name)) === path);

/**
 * The existing ones. A listed directory that holds something the process needs
 * (an agent binary installed under `~/.claude/local`, say) is not exempted as a
 * whole: only the path to what is needed stays readable, and every other entry
 * of the directory, login files included, is hidden. A needed path that
 * contains a listed directory exposes it, since it is the process's own.
 */
export function developerSecrets(home: string, needed: readonly string[]): string[] {
  const wanted = needed.filter(existsSync).map((path) => realpathSync.native(path));
  const hidden: string[] = [];
  const carve = (directory: string): void => {
    if (wanted.some((path) => path === directory || directory.startsWith(path + sep))) return; // the process's own
    if (!wanted.some((path) => path.startsWith(directory + sep))) {
      hidden.push(directory);
      return;
    }
    for (const entry of readdirSync(directory)) {
      const child = join(directory, entry);
      let real: string;
      try {
        real = realpathSync.native(child);
      } catch {
        continue; // a dangling link reads nothing
      }
      // A link that leaves the directory is hidden where it points, if that is somewhere listed anyway.
      if (real !== child && !real.startsWith(directory + sep)) continue;
      carve(real);
    }
  };
  for (const name of SECRETS) {
    const path = join(home, name);
    if (existsSync(path)) carve(realpathSync.native(path));
  }
  return hidden;
}

/** Prefixes a command with the sandbox. The profile is passed as text, so no file is left behind. */
export function sandboxed(policy: SandboxPolicy): (binary: string, args: readonly string[]) => { binary: string; args: string[] } {
  const profile = seatbeltProfile(policy);
  return (binary, args) => ({ binary: SANDBOX_EXEC, args: ['-p', profile, binary, ...args] });
}
