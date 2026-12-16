/**
 * The GitLab token. It is read from the environment or from a private file,
 * never from argv, and is wrapped so that logging, JSON and string conversion
 * cannot reveal it. See docs/security/S5_THREAT_MODEL.md.
 */
import { closeSync, constants, fstatSync, openSync, readSync } from 'node:fs';
import { inspect } from 'node:util';

const SHAPE = /^[A-Za-z0-9_.-]{8,512}$/;

export class CredentialRefused extends Error {}

export class Secret {
  readonly #value: string;

  constructor(value: string) {
    if (!SHAPE.test(value)) throw new CredentialRefused('the token has an unexpected shape (8 to 512 of A-Z a-z 0-9 _ . -)');
    this.#value = value;
  }

  /** The only way to read the value. Call it where the request is built. */
  reveal(): string {
    return this.#value;
  }

  /** The forms in which the token could appear in output: raw and as Basic credentials. */
  forms(): string[] {
    const basic = Buffer.from(`oauth2:${this.#value}`).toString('base64');
    return [this.#value, basic, encodeURIComponent(this.#value)];
  }

  toString(): string {
    return '[redacted token]';
  }
  toJSON(): string {
    return '[redacted token]';
  }
  [inspect.custom](): string {
    return '[redacted token]';
  }
}

export type TokenSource =
  | { readonly kind: 'env'; readonly name: string; readonly env?: Readonly<Record<string, string | undefined>> }
  | { readonly kind: 'file'; readonly path: string };

/** Reads the token. A file must be a regular file owned by this user, readable by nobody else (0600). */
export function readToken(source: TokenSource): Secret {
  if (source.kind === 'env') {
    const value = (source.env ?? process.env)[source.name];
    if (value === undefined || value === '') throw new CredentialRefused(`environment variable ${source.name} is not set`);
    return new Secret(value.trim());
  }
  let fd: number;
  try {
    // O_NOFOLLOW: a symlink in place of the file is refused rather than followed.
    fd = openSync(source.path, constants.O_RDONLY | constants.O_NOFOLLOW);
  } catch {
    throw new CredentialRefused('the token file cannot be opened (missing, or a symbolic link)');
  }
  try {
    const stat = fstatSync(fd);
    if (!stat.isFile()) throw new CredentialRefused('the token file is not a regular file');
    if (typeof process.getuid === 'function' && stat.uid !== process.getuid()) {
      throw new CredentialRefused('the token file is not owned by the current user');
    }
    if ((stat.mode & 0o077) !== 0) throw new CredentialRefused('the token file must not be accessible by group or others (use mode 0600)');
    if (stat.size > 1024) throw new CredentialRefused('the token file is too large');
    const buffer = Buffer.alloc(stat.size);
    readSync(fd, buffer, 0, stat.size, 0);
    return new Secret(buffer.toString('utf8').trim());
  } finally {
    closeSync(fd);
  }
}

/** Replaces every form of the secrets in `text`. Applied to everything that can reach a log, an error or a record. */
export function redact(text: string, secrets: readonly Secret[]): string {
  let out = text;
  for (const secret of secrets) for (const form of secret.forms()) out = out.split(form).join('[redacted]');
  return out;
}
