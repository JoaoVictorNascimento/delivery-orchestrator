/**
 * Minimal GitLab REST client. One pinned origin, no redirects, bounded time and
 * size, and an explicit answer for "the list may be incomplete".
 */
import { type Pinned } from './config.js';
import { redact, type Secret } from './secret.js';

export class GitLabError extends Error {
  constructor(
    message: string,
    readonly status?: number,
  ) {
    super(message);
  }
}

/** A list that could not be read completely. Callers map it to unknown, never to an empty list. */
export class Incomplete extends GitLabError {}

export const MAX_BODY_BYTES = 2 * 1024 * 1024;
export const PAGE_SIZE = 100;
export const MAX_PAGES = 10;

export interface Reply {
  readonly status: number;
  readonly body: unknown;
  readonly nextPage: string | null;
}

export class GitLabClient {
  readonly #pin: Pinned;
  readonly #secret: Secret;
  readonly #timeoutMs: number;

  constructor(pin: Pinned, secret: Secret, timeoutMs = 15_000) {
    this.#pin = pin;
    this.#secret = secret;
    this.#timeoutMs = timeoutMs;
  }

  /** `path` is relative to the project; query values are encoded here. */
  async request(method: 'GET' | 'POST', path: string, query: Record<string, string> = {}, body?: unknown): Promise<Reply> {
    const url = new URL(this.#pin.apiBase + path);
    for (const [key, value] of Object.entries(query)) url.searchParams.set(key, value);
    if (url.origin !== this.#pin.origin) throw new GitLabError('request left the pinned origin');
    let response: Response;
    try {
      response = await fetch(url, {
        method,
        redirect: 'manual', // a redirect could carry the token elsewhere
        signal: AbortSignal.timeout(this.#timeoutMs),
        headers: {
          'PRIVATE-TOKEN': this.#secret.reveal(),
          accept: 'application/json',
          ...(body === undefined ? {} : { 'content-type': 'application/json' }),
        },
        ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      });
    } catch (error) {
      throw new GitLabError(redact(`GitLab request failed: ${error instanceof Error ? error.message : String(error)}`, [this.#secret]));
    }
    if (response.status >= 300 && response.status < 400) {
      await response.body?.cancel();
      throw new GitLabError(`GitLab answered with a redirect (${response.status}); not followed`, response.status);
    }
    const text = await readLimited(response);
    let parsed: unknown;
    if (text.length > 0) {
      try {
        parsed = JSON.parse(text);
      } catch {
        if (response.ok) throw new GitLabError('GitLab answered with something that is not JSON', response.status);
      }
    }
    if (!response.ok) throw new GitLabError(`GitLab answered ${response.status} to ${method} ${path.split('?')[0]}`, response.status);
    return { status: response.status, body: parsed, nextPage: response.headers.get('x-next-page') };
  }

  /**
   * Every item of a paginated list. A missing or inconsistent pagination header, a
   * non-array page, or more than MAX_PAGES pages raises Incomplete.
   */
  async list(path: string, query: Record<string, string> = {}): Promise<unknown[]> {
    const items: unknown[] = [];
    let page = '1';
    for (let n = 0; n < MAX_PAGES; n += 1) {
      const reply = await this.request('GET', path, { ...query, per_page: String(PAGE_SIZE), page });
      if (!Array.isArray(reply.body)) throw new Incomplete('GitLab answered a list request with something that is not a list');
      if (reply.body.length > PAGE_SIZE) throw new Incomplete('GitLab returned more items than a page allows');
      items.push(...reply.body);
      // null: the header is absent, so we cannot tell whether more pages exist.
      if (reply.nextPage === null) throw new Incomplete('GitLab did not say whether more pages exist');
      if (reply.nextPage === '') return items;
      if (!/^\d{1,4}$/.test(reply.nextPage) || Number(reply.nextPage) !== Number(page) + 1) {
        throw new Incomplete('GitLab gave an unexpected next page');
      }
      page = reply.nextPage;
    }
    throw new Incomplete(`the list has more than ${MAX_PAGES} pages`);
  }
}

async function readLimited(response: Response): Promise<string> {
  const reader = response.body?.getReader();
  if (!reader) return '';
  const chunks: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > MAX_BODY_BYTES) {
      await reader.cancel();
      throw new GitLabError('GitLab response is too large');
    }
    chunks.push(value);
  }
  return Buffer.concat(chunks).toString('utf8');
}
