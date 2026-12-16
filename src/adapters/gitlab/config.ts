/** Where the lab project lives. The host is pinned: the token is only ever sent to this origin. */
export class LabConfigRefused extends Error {}

export interface LabConfig {
  /** `https://host[:port]`. Plain http is accepted only for a loopback host and only with `allowLoopbackHttp`. */
  readonly baseUrl: string;
  /** `group/project` (nested groups allowed). A numeric id is not accepted: Git needs the path. */
  readonly project: string;
  readonly allowLoopbackHttp?: boolean;
  /** Per-request time limit. */
  readonly timeoutMs?: number;
  /** Trust that the project removes approvals when a new revision is pushed; otherwise approvals stay unknown. */
  readonly approvalsResetOnPush?: boolean;
}

export interface Pinned {
  readonly origin: string;
  readonly project: string;
  /** Path of the Git remote, `/group/project.git`. */
  readonly remoteUrl: string;
  readonly apiBase: string;
}

const LOOPBACK = new Set(['127.0.0.1', '[::1]', 'localhost']);
const PROJECT = /^[A-Za-z0-9_.-]+(\/[A-Za-z0-9_.-]+)+$/;

export function pin(config: LabConfig): Pinned {
  let url: URL;
  try {
    url = new URL(config.baseUrl);
  } catch {
    throw new LabConfigRefused('baseUrl is not a URL');
  }
  if (url.username || url.password || url.search || url.hash || (url.pathname !== '/' && url.pathname !== '')) {
    throw new LabConfigRefused('baseUrl must be a bare origin without credentials, path, query or fragment');
  }
  const loopback = LOOPBACK.has(url.hostname);
  if (url.protocol === 'http:') {
    if (!(loopback && config.allowLoopbackHttp)) throw new LabConfigRefused('plain http is only allowed for a loopback host in tests');
  } else if (url.protocol !== 'https:') {
    throw new LabConfigRefused('baseUrl must use https');
  }
  if (!loopback && process.env['NODE_TLS_REJECT_UNAUTHORIZED'] === '0') {
    throw new LabConfigRefused('NODE_TLS_REJECT_UNAUTHORIZED=0 disables certificate checks; refusing to send a token');
  }
  if (!PROJECT.test(config.project) || config.project.split('/').some((part) => part === '.' || part === '..' || part.endsWith('.git'))) {
    throw new LabConfigRefused('project must be a group/project path');
  }
  return {
    origin: url.origin,
    project: config.project,
    remoteUrl: `${url.origin}/${config.project}.git`,
    apiBase: `${url.origin}/api/v4/projects/${encodeURIComponent(config.project)}`,
  };
}
