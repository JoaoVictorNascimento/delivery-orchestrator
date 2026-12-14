/**
 * Optional operating-system containment for macOS (Seatbelt, `sandbox-exec`).
 * Without it the agent is only supervised: it can read and write whatever the
 * user can. With it, writes are limited to the working copy and the agent's own
 * directories, `.git` is read-only, and chosen paths (the data directory, the
 * orchestrator's database) cannot be read at all. The profile is a defence in
 * depth that is verified on macOS only; see docs/security/S6_THREAT_MODEL.md.
 */
import { realpathSync } from 'node:fs';

export interface SandboxPolicy {
  /** The working copy: writable, except `.git`. */
  readonly root: string;
  /** Other writable directories (the agent's HOME and temporary directory). */
  readonly writable: readonly string[];
  /** Paths the agent can neither read nor write, such as the data directory. */
  readonly hidden: readonly string[];
}

export const SANDBOX_EXEC = '/usr/bin/sandbox-exec';

/** SBPL string literal. Anything that is not a plain path character is refused. */
function literal(path: string): string {
  const real = realpathSync(path);
  if (!/^[\w@%+=:,./ -]+$/.test(real)) throw new Error(`path cannot be used in a sandbox profile: ${real}`);
  return `"${real}"`;
}

export function seatbeltProfile(policy: SandboxPolicy): string {
  const writable = [policy.root, ...policy.writable].map((path) => `(subpath ${literal(path)})`).join(' ');
  const hidden = policy.hidden.map((path) => `(subpath ${literal(path)})`).join(' ');
  const git = `(subpath ${literal(`${policy.root}/.git`)})`;
  // The last matching rule wins.
  return [
    '(version 1)',
    '(allow default)',
    '(deny file-write*)',
    `(allow file-write* ${writable} (literal "/dev/null") (literal "/dev/tty") (subpath "/dev/fd"))`,
    `(deny file-write* ${git})`,
    hidden ? `(deny file-read* file-write* ${hidden})` : '',
  ]
    .filter(Boolean)
    .join('\n');
}

/** Prefixes a command with the sandbox. The profile is passed as text, so no file is left behind. */
export function sandboxed(policy: SandboxPolicy): (binary: string, args: readonly string[]) => { binary: string; args: string[] } {
  const profile = seatbeltProfile(policy);
  return (binary, args) => ({ binary: SANDBOX_EXEC, args: ['-p', profile, binary, ...args] });
}
