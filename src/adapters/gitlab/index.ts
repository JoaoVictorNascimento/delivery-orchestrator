import { GitLabAdapter, type AdapterOptions } from './adapter.js';
import { GitLabClient } from './client.js';
import { type LabConfig, pin } from './config.js';
import { DEFAULT_PROTECTED, type RemoteTarget } from './remote.js';
import { readToken, type TokenSource } from './secret.js';

export { GitLabAdapter, GitLabPending } from './adapter.js';
export { GitLabError, Incomplete } from './client.js';
export { type LabConfig, LabConfigRefused } from './config.js';
export { type RemoteTarget } from './remote.js';
export { CredentialRefused, readToken, redact, Secret, type TokenSource } from './secret.js';

/**
 * Builds the GitLab port and the matching Git remote from one pinned
 * configuration, so the API and the push can only ever reach the same host.
 */
export function createLab(
  config: LabConfig,
  tokenSource: TokenSource,
  options: Pick<AdapterOptions, 'processing' | 'sleep'> & { protectedBranches?: readonly string[] } = {},
): { gitlab: GitLabAdapter; remote: RemoteTarget } {
  const pinned = pin(config);
  const secret = readToken(tokenSource);
  const gitlab = new GitLabAdapter(new GitLabClient(pinned, secret, config.timeoutMs), pinned, {
    ...options,
    ...(config.approvalsResetOnPush === undefined ? {} : { approvalsResetOnPush: config.approvalsResetOnPush }),
  });
  const remote: RemoteTarget = {
    url: pinned.remoteUrl,
    secret,
    loopbackHttp: pinned.origin.startsWith('http:'),
    protectedBranches: [...DEFAULT_PROTECTED, ...(options.protectedBranches ?? [])],
  };
  return { gitlab, remote };
}
