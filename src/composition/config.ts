/**
 * The one configuration file of a real delivery (S6.5). It is validated in full
 * before anything is built: unknown keys, relative paths, and anything that looks
 * like a credential are refused. Errors name keys, never values.
 */
import { closeSync, constants, fstatSync, openSync, readSync, realpathSync } from 'node:fs';
import { isAbsolute } from 'node:path';
import { RESERVED_ENV } from '../adapters/env-names.js';
import type { Check } from '../adapters/git/checks.js';
import { checkProvider, DEFAULT_PROVIDER } from '../adapters/agent/provider.js';
import type { LabConfig } from '../adapters/gitlab/index.js';

export class RealConfigRefused extends Error {}

export interface RealConfig {
  readonly enableRealAgent: true;
  readonly repository: { readonly path: string; readonly checks: readonly Check[] };
  readonly gitlab: LabConfig;
  /** Where the token is read from. The token itself is never part of the file. */
  readonly token: { readonly env: string } | { readonly file: string };
  /** Database and records of the orchestrator. Outside the working copy. */
  readonly dataDir: string;
  readonly agent: {
    /** The `agent.provider` key; `claude` when absent. */
    readonly provider: string;
    readonly binary: string;
    readonly home: string;
    readonly runsDirectory: string;
    readonly model?: string;
    readonly passEnv?: readonly string[];
  };
  readonly deniedLocalPorts?: readonly number[];
  readonly allowUncontained?: boolean;
}

type Json = Record<string, unknown>;
const isObject = (value: unknown): value is Json => typeof value === 'object' && value !== null && !Array.isArray(value);

/** Key names that mean a credential was put in the file. */
const SECRET_KEY = /token|secret|password|passwd|credential|apikey|api_key|private/i;
/** Values that are recognizably a credential, wherever they are written. */
const SECRET_VALUE = /\b(?:glpat|gldt|glptt|glft|glrt|glcbt|gloas|glsoat|glagent)-[A-Za-z0-9_-]{6,}|sk-ant-|-----BEGIN [A-Z ]*PRIVATE KEY|(?:https?:\/\/)[^/\s:@]+:[^/\s@]+@/;
const ENV_NAME = /^[A-Z_][A-Z0-9_]*$/;
const MAX_BYTES = 64 * 1024;

function walk(value: unknown, path: string): void {
  if (typeof value === 'string' && SECRET_VALUE.test(value)) {
    throw new RealConfigRefused(`${path} contains something that looks like a credential; credentials never go in the configuration`);
  }
  if (Array.isArray(value)) value.forEach((item, index) => walk(item, `${path}[${index}]`));
  else if (isObject(value)) {
    for (const [key, item] of Object.entries(value)) {
      // `token` is the one block allowed, and only to say where to read it from.
      if (SECRET_KEY.test(key) && !(path === '$' && key === 'token')) {
        throw new RealConfigRefused(`${path}.${key}: a key named like a credential is refused; credentials never go in the configuration`);
      }
      walk(item, `${path}.${key}`);
    }
  }
}

function only(object: Json, allowed: readonly string[], where: string): void {
  for (const key of Object.keys(object)) {
    if (!allowed.includes(key)) throw new RealConfigRefused(`${where}: unknown key "${key.slice(0, 40)}"`);
  }
}

function object(value: unknown, where: string): Json {
  if (!isObject(value)) throw new RealConfigRefused(`${where} must be an object`);
  return value;
}

function text(value: unknown, where: string): string {
  if (typeof value !== 'string' || value === '' || value.includes('\0')) throw new RealConfigRefused(`${where} must be a non-empty string`);
  return value;
}

function absolute(value: unknown, where: string): string {
  const path = text(value, where);
  if (!isAbsolute(path)) throw new RealConfigRefused(`${where} must be an absolute path`);
  return path;
}

function strings(value: unknown, where: string): string[] {
  if (!Array.isArray(value) || !value.every((item) => typeof item === 'string')) throw new RealConfigRefused(`${where} must be a list of strings`);
  return value as string[];
}

function parseChecks(value: unknown, tokenEnv: string | undefined): Check[] {
  if (!Array.isArray(value) || value.length === 0) throw new RealConfigRefused('repository.checks must be a non-empty list');
  return value.map((entry, index) => {
    const where = `repository.checks[${index}]`;
    const check = object(entry, where);
    only(check, ['name', 'command', 'timeoutMs', 'env'], where);
    const command = strings(check['command'], `${where}.command`);
    if (command.length === 0 || command[0] === '') throw new RealConfigRefused(`${where}.command needs a program`);
    const timeoutMs = check['timeoutMs'];
    if (timeoutMs !== undefined && !(Number.isInteger(timeoutMs) && (timeoutMs as number) > 0)) {
      throw new RealConfigRefused(`${where}.timeoutMs must be a positive integer`);
    }
    const env = check['env'] === undefined ? undefined : strings(check['env'], `${where}.env`);
    for (const name of env ?? []) {
      if (!ENV_NAME.test(name) || RESERVED_ENV.test(name) || SECRET_KEY.test(name) || /^(GITLAB|GL_|DELIVERY)/.test(name) || name === tokenEnv) {
        throw new RealConfigRefused(`${where}.env: variable ${name.slice(0, 40)} cannot be passed to a check`);
      }
    }
    return {
      name: text(check['name'], `${where}.name`),
      command,
      ...(timeoutMs === undefined ? {} : { timeoutMs: timeoutMs as number }),
      ...(env === undefined ? {} : { env }),
    };
  });
}

/** Validates already-parsed JSON. Pure: touches no file and no process. */
export function parseRealConfig(input: unknown): RealConfig {
  const root = object(input, 'the configuration');
  walk(root, '$');
  only(root, ['enableRealAgent', 'repository', 'gitlab', 'token', 'dataDir', 'agent', 'deniedLocalPorts', 'allowUncontained'], 'the configuration');
  if (root['enableRealAgent'] !== true) {
    throw new RealConfigRefused('the configuration does not set "enableRealAgent": true; nothing was started');
  }

  const tokenBlock = object(root['token'], 'token');
  only(tokenBlock, ['env', 'file'], 'token');
  if ((tokenBlock['env'] === undefined) === (tokenBlock['file'] === undefined)) {
    throw new RealConfigRefused('token needs exactly one of "env" (a variable name) or "file" (an absolute path)');
  }
  let token: RealConfig['token'];
  if (tokenBlock['env'] !== undefined) {
    const name = text(tokenBlock['env'], 'token.env');
    if (!ENV_NAME.test(name)) throw new RealConfigRefused('token.env must be the NAME of an environment variable, not its value');
    if (RESERVED_ENV.test(name)) throw new RealConfigRefused('token.env cannot be a variable such as PATH or HOME');
    token = { env: name };
  } else {
    token = { file: absolute(tokenBlock['file'], 'token.file') };
  }

  const repository = object(root['repository'], 'repository');
  only(repository, ['path', 'checks'], 'repository');
  const gitlab = object(root['gitlab'], 'gitlab');
  only(gitlab, ['baseUrl', 'project', 'allowLoopbackHttp', 'timeoutMs', 'approvalsResetOnPush'], 'gitlab');
  const baseUrl = text(gitlab['baseUrl'], 'gitlab.baseUrl');
  const project = text(gitlab['project'], 'gitlab.project');
  for (const key of ['allowLoopbackHttp', 'approvalsResetOnPush'] as const) {
    if (gitlab[key] !== undefined && typeof gitlab[key] !== 'boolean') throw new RealConfigRefused(`gitlab.${key} must be true or false`);
  }
  if (gitlab['timeoutMs'] !== undefined && !(Number.isInteger(gitlab['timeoutMs']) && (gitlab['timeoutMs'] as number) > 0)) {
    throw new RealConfigRefused('gitlab.timeoutMs must be a positive integer');
  }
  const agent = object(root['agent'], 'agent');
  only(agent, ['provider', 'binary', 'home', 'runsDirectory', 'model', 'passEnv'], 'agent');
  let provider: string = DEFAULT_PROVIDER;
  if (agent['provider'] !== undefined) {
    try {
      provider = checkProvider(agent['provider']);
    } catch (error) {
      throw new RealConfigRefused((error as Error).message);
    }
  }
  const passEnv = agent['passEnv'] === undefined ? undefined : strings(agent['passEnv'], 'agent.passEnv');
  if (passEnv?.includes((token as { env?: string }).env ?? '')) throw new RealConfigRefused('agent.passEnv cannot include the token variable');
  const ports = root['deniedLocalPorts'];
  if (ports !== undefined && !(Array.isArray(ports) && ports.every((p) => Number.isInteger(p) && p > 0 && p < 65536))) {
    throw new RealConfigRefused('deniedLocalPorts must be a list of ports');
  }
  if (root['allowUncontained'] !== undefined && typeof root['allowUncontained'] !== 'boolean') {
    throw new RealConfigRefused('allowUncontained must be true or false');
  }

  return {
    enableRealAgent: true,
    repository: {
      path: absolute(repository['path'], 'repository.path'),
      checks: parseChecks(repository['checks'], 'env' in token ? token.env : undefined),
    },
    gitlab: {
      baseUrl,
      project,
      ...(gitlab['allowLoopbackHttp'] === undefined ? {} : { allowLoopbackHttp: gitlab['allowLoopbackHttp'] as boolean }),
      ...(gitlab['timeoutMs'] === undefined ? {} : { timeoutMs: gitlab['timeoutMs'] as number }),
      ...(gitlab['approvalsResetOnPush'] === undefined ? {} : { approvalsResetOnPush: gitlab['approvalsResetOnPush'] as boolean }),
    },
    token,
    dataDir: absolute(root['dataDir'], 'dataDir'),
    agent: {
      provider: provider,
      binary: absolute(agent['binary'], 'agent.binary'),
      home: absolute(agent['home'], 'agent.home'),
      runsDirectory: absolute(agent['runsDirectory'], 'agent.runsDirectory'),
      ...(agent['model'] === undefined ? {} : { model: text(agent['model'], 'agent.model') }),
      ...(passEnv === undefined ? {} : { passEnv }),
    },
    ...(ports === undefined ? {} : { deniedLocalPorts: ports as number[] }),
    ...(root['allowUncontained'] === undefined ? {} : { allowUncontained: root['allowUncontained'] as boolean }),
  };
}

/** Reads the file without following a link, as a regular file of this user that others cannot write. */
export function readConfigFile(path: string): { config: RealConfig; file: string } {
  let fd: number;
  try {
    fd = openSync(path, constants.O_RDONLY | constants.O_NOFOLLOW);
  } catch {
    throw new RealConfigRefused('the configuration file cannot be opened (missing, or a symbolic link)');
  }
  try {
    const stat = fstatSync(fd);
    if (!stat.isFile()) throw new RealConfigRefused('the configuration is not a regular file');
    if (typeof process.getuid === 'function' && stat.uid !== process.getuid()) {
      throw new RealConfigRefused('the configuration file is not owned by the current user');
    }
    if ((stat.mode & 0o022) !== 0) throw new RealConfigRefused('the configuration file must not be writable by group or others');
    if (stat.size > MAX_BYTES) throw new RealConfigRefused('the configuration file is too large');
    const buffer = Buffer.alloc(stat.size);
    readSync(fd, buffer, 0, stat.size, 0);
    let parsed: unknown;
    try {
      parsed = JSON.parse(buffer.toString('utf8'));
    } catch {
      throw new RealConfigRefused('the configuration is not valid JSON');
    }
    return { config: parseRealConfig(parsed), file: realpathSync.native(path) };
  } finally {
    closeSync(fd);
  }
}
