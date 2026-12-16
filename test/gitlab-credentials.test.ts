import { chmodSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { inspect } from 'node:util';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { CredentialRefused, LabConfigRefused, readToken, redact, Secret } from '../src/adapters/gitlab/index.js';
import { pin } from '../src/adapters/gitlab/config.js';

const TOKEN = 'glpat-SYNTHETIC0000token';
let dir: string;
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'delivery-s5-cred-'));
});
afterEach(() => rmSync(dir, { recursive: true, force: true }));

describe('token source', () => {
  it('reads the environment', () => {
    expect(readToken({ kind: 'env', name: 'T', env: { T: ` ${TOKEN}\n` } }).reveal()).toBe(TOKEN);
  });

  it('refuses a missing or empty variable', () => {
    expect(() => readToken({ kind: 'env', name: 'T', env: {} })).toThrow(CredentialRefused);
    expect(() => readToken({ kind: 'env', name: 'T', env: { T: '' } })).toThrow(CredentialRefused);
  });

  it('reads a 0600 file', () => {
    const file = join(dir, 'token');
    writeFileSync(file, `${TOKEN}\n`, { mode: 0o600 });
    expect(readToken({ kind: 'file', path: file }).reveal()).toBe(TOKEN);
  });

  it.each([0o644, 0o640, 0o604, 0o660])('refuses a file with mode %o', (mode) => {
    const file = join(dir, 'token');
    writeFileSync(file, TOKEN);
    chmodSync(file, mode);
    expect(() => readToken({ kind: 'file', path: file })).toThrow(/must not be accessible/);
  });

  it('refuses a symbolic link, even to a private file', () => {
    const real = join(dir, 'real');
    writeFileSync(real, TOKEN, { mode: 0o600 });
    symlinkSync(real, join(dir, 'link'));
    expect(() => readToken({ kind: 'file', path: join(dir, 'link') })).toThrow(CredentialRefused);
  });

  it('refuses a directory, a missing file and values with an unexpected shape', () => {
    expect(() => readToken({ kind: 'file', path: dir })).toThrow(CredentialRefused);
    expect(() => readToken({ kind: 'file', path: join(dir, 'nope') })).toThrow(CredentialRefused);
    for (const value of ['short', 'has space inside token', 'line\ninjected: header', `${TOKEN}\r\nX-Evil: 1`, 'a'.repeat(600)]) {
      expect(() => new Secret(value)).toThrow(CredentialRefused);
    }
  });

  it('does not put the value in the error text', () => {
    const file = join(dir, 'token');
    writeFileSync(file, TOKEN, { mode: 0o644 });
    try {
      readToken({ kind: 'file', path: file });
    } catch (error) {
      expect(String(error)).not.toContain(TOKEN);
    }
  });
});

describe('the secret does not leak by accident', () => {
  const secret = new Secret(TOKEN);
  it('is redacted by every conversion', () => {
    for (const text of [`${secret}`, JSON.stringify({ secret }), inspect(secret), inspect({ nested: [secret] }), String(secret)]) {
      expect(text).not.toContain(TOKEN);
    }
  });

  it('is removed from text in each form it can take', () => {
    const basic = Buffer.from(`oauth2:${TOKEN}`).toString('base64');
    const out = redact(`a ${TOKEN} b Authorization: Basic ${basic} c`, [secret]);
    expect(out).not.toContain(TOKEN);
    expect(out).not.toContain(basic);
  });
});

describe('host pinning', () => {
  const base = { project: 'lab/synthetic' };
  it('accepts an https origin', () => {
    const pinned = pin({ ...base, baseUrl: 'https://gitlab.example.invalid' });
    expect(pinned.origin).toBe('https://gitlab.example.invalid');
    expect(pinned.remoteUrl).toBe('https://gitlab.example.invalid/lab/synthetic.git');
    expect(pinned.apiBase).toBe('https://gitlab.example.invalid/api/v4/projects/lab%2Fsynthetic');
  });

  it.each([
    'http://gitlab.example.invalid',
    'ftp://gitlab.example.invalid',
    'https://user:pass@gitlab.example.invalid',
    'https://gitlab.example.invalid/sub',
    'https://gitlab.example.invalid/?a=b',
    'https://gitlab.example.invalid/#x',
    'not a url',
  ])('refuses %s', (baseUrl) => {
    expect(() => pin({ ...base, baseUrl })).toThrow(LabConfigRefused);
  });

  it('allows plain http only for a loopback host and only when asked', () => {
    expect(() => pin({ ...base, baseUrl: 'http://127.0.0.1:1234' })).toThrow(LabConfigRefused);
    expect(() => pin({ ...base, baseUrl: 'http://gitlab.example.invalid', allowLoopbackHttp: true })).toThrow(LabConfigRefused);
    expect(pin({ ...base, baseUrl: 'http://127.0.0.1:1234', allowLoopbackHttp: true }).origin).toBe('http://127.0.0.1:1234');
  });

  it.each(['', '123', 'a', '../x', 'a/../b', 'a/b.git', 'a b/c', 'a/b?x=1', 'a//b', '/a/b'])('refuses project %j', (project) => {
    expect(() => pin({ baseUrl: 'https://gitlab.example.invalid', project })).toThrow(LabConfigRefused);
  });

  it('refuses to send a token when certificate checks are disabled', () => {
    const previous = process.env['NODE_TLS_REJECT_UNAUTHORIZED'];
    process.env['NODE_TLS_REJECT_UNAUTHORIZED'] = '0';
    try {
      expect(() => pin({ ...base, baseUrl: 'https://gitlab.example.invalid' })).toThrow(/certificate/);
    } finally {
      if (previous === undefined) delete process.env['NODE_TLS_REJECT_UNAUTHORIZED'];
      else process.env['NODE_TLS_REJECT_UNAUTHORIZED'] = previous;
    }
  });
});
