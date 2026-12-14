/**
 * How the Git adapter talks to the one authorized remote. The URL comes from the
 * pinned configuration, never from the repository's own remotes, and the token
 * travels only in the environment of the Git child process.
 */
import { redact, type Secret } from './secret.js';

export interface RemoteTarget {
  /** `https://host/group/project.git`, built from the pinned configuration. */
  readonly url: string;
  readonly secret: Secret;
  /** The URL is plain http on a loopback host (tests only). */
  readonly loopbackHttp: boolean;
  /** Branches that are never pushed to. Defaults to the usual integration branches. */
  readonly protectedBranches?: readonly string[];
}

export const DEFAULT_PROTECTED = ['main', 'master', 'develop', 'trunk', 'production', 'release'] as const;

/** Non-secret options, as `-c` arguments placed before the Git subcommand. */
export function remoteArgs(remote: RemoteTarget): string[] {
  const scheme = remote.loopbackHttp ? 'http' : 'https';
  return [
    `protocol.${scheme}.allow=always`,
    'http.sslVerify=true',
    'http.followRedirects=false', // a redirect could carry the credential to another host
    'http.proxy=',
    'credential.helper=',
    'core.askPass=',
  ].flatMap((setting) => ['-c', setting]);
}

/** The credential, as a header, through Git's environment configuration (never argv). */
export function remoteEnv(remote: RemoteTarget): Record<string, string> {
  const basic = Buffer.from(`oauth2:${remote.secret.reveal()}`).toString('base64');
  return {
    GIT_CONFIG_COUNT: '1',
    GIT_CONFIG_KEY_0: 'http.extraHeader',
    GIT_CONFIG_VALUE_0: `Authorization: Basic ${basic}`,
  };
}

export const scrub = (text: string, remote: RemoteTarget): string => redact(text, [remote.secret]);

/** Repository configuration that could redirect, proxy or capture a remote operation. */
export function isUnsafeRemoteConfig(key: string): boolean {
  return (
    key.startsWith('url.') ||
    key.startsWith('credential.') ||
    key.startsWith('http.') ||
    key.startsWith('push.') ||
    key.startsWith('transfer.') ||
    key.startsWith('protocol.') ||
    key.startsWith('include') ||
    key === 'core.askpass' ||
    key === 'core.sshcommand' ||
    key === 'core.gitproxy' ||
    key === 'core.alternaterefscommand' ||
    /^remote\..*\.(proxy|uploadpack|receivepack|vcs)$/.test(key)
  );
}
