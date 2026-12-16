/**
 * An in-process fake GitLab on 127.0.0.1 with synthetic data: the REST subset the
 * adapter uses, plus Git smart HTTP served by the real `git http-backend` from a
 * bare repository in a temporary directory. Nothing leaves the machine.
 */
import { execFileSync, spawn } from 'node:child_process';
import { mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

export const PROJECT = 'lab/synthetic';
export const TOKEN = 'glpat-SYNTHETIC0000token';

export interface Mr {
  iid: number;
  source: string;
  target: string;
  sha: string;
  processed: boolean;
  state: string;
  detailed: string;
  sourceProject: number;
  title: string;
}

export interface Logged {
  method: string;
  url: string;
  headers: IncomingMessage['headers'];
  body: string;
}

type Override = (req: IncomingMessage, res: ServerResponse, url: URL) => boolean;

export class FakeGitLabServer {
  readonly requests: Logged[] = [];
  readonly mrs: Mr[] = [];
  /** Raw payloads added to the merge request list as they are (adversarial content). */
  rawMrs: unknown[] = [];
  pipelines: { id: number; sha: string; jobs: unknown[]; status?: string; bridges?: unknown[] }[] = [];
  approvals: unknown = { approvals_required: 0, approvals_left: 0, approved: true, approved_by: [] };
  discussions: unknown[] = [];
  extraBranches: string[] = [];
  autoProcess = true;
  omitNextPage = false;
  /** Ignore source/target filters, as a misbehaving server might. */
  ignoreFilters = false;
  /** Create the merge request but cut the connection instead of answering. */
  loseCreateResponse = false;
  overrides: Override[] = [];
  created = 0;
  projectId = 7;

  readonly root: string;
  readonly bare: string;
  #server!: Server;
  url!: string;

  private constructor(root: string) {
    this.root = root;
    this.bare = join(root, 'lab', 'synthetic.git');
  }

  static async start(): Promise<FakeGitLabServer> {
    const root = realpathSync(mkdtempSync(join(tmpdir(), 'delivery-s5-')));
    const fake = new FakeGitLabServer(root);
    mkdirSync(fake.bare, { recursive: true });
    const env = { PATH: process.env['PATH']!, HOME: root, GIT_CONFIG_NOSYSTEM: '1' };
    execFileSync('git', ['init', '--bare', '-q', '-b', 'main', fake.bare], { env });
    execFileSync('git', ['-C', fake.bare, 'config', 'http.receivepack', 'true'], { env });
    fake.#server = createServer((req, res) => void fake.#handle(req, res));
    await new Promise<void>((done) => fake.#server.listen(0, '127.0.0.1', done));
    fake.url = `http://127.0.0.1:${(fake.#server.address() as AddressInfo).port}`;
    return fake;
  }

  async stop(): Promise<void> {
    this.#server.closeAllConnections();
    await new Promise((done) => this.#server.close(done));
    rmSync(this.root, { recursive: true, force: true });
  }

  /** What the bare repository holds, read with Git directly (not through the adapter). */
  branchHead(branch: string): string | undefined {
    try {
      return execFileSync('git', ['-C', this.bare, 'rev-parse', '-q', '--verify', `refs/heads/${branch}`], { encoding: 'utf8' }).trim();
    } catch {
      return undefined;
    }
  }

  branches(): string[] {
    const out = execFileSync('git', ['-C', this.bare, 'for-each-ref', '--format=%(refname:short)', 'refs/heads'], { encoding: 'utf8' });
    return [...out.split('\n').filter(Boolean), ...this.extraBranches];
  }

  addMr(partial: Partial<Mr> & { source: string; target: string }): Mr {
    this.created += 1;
    const mr: Mr = {
      iid: this.created,
      sha: this.branchHead(partial.source) ?? '0'.repeat(40),
      processed: true,
      state: 'opened',
      detailed: 'mergeable',
      sourceProject: this.projectId,
      title: 'Delivery',
      ...partial,
    };
    this.mrs.push(mr);
    return mr;
  }

  /** GitLab finishes processing pushes: every merge request follows its branch. */
  process(): void {
    for (const mr of this.mrs) {
      const head = this.branchHead(mr.source);
      if (head) mr.sha = head;
      mr.processed = true;
      if (mr.detailed === 'preparing') mr.detailed = 'mergeable';
    }
  }

  #mrJson(mr: Mr) {
    return {
      iid: mr.iid,
      web_url: `${this.url}/${PROJECT}/-/merge_requests/${mr.iid}`,
      source_branch: mr.source,
      target_branch: mr.target,
      sha: mr.sha,
      state: mr.state,
      title: mr.title,
      project_id: this.projectId,
      source_project_id: mr.sourceProject,
      detailed_merge_status: mr.processed ? mr.detailed : 'preparing',
      diff_refs: { head_sha: mr.processed ? mr.sha : null },
    };
  }

  #send(res: ServerResponse, status: number, body: unknown, headers: Record<string, string> = {}) {
    res.writeHead(status, { 'content-type': 'application/json', ...headers });
    res.end(JSON.stringify(body));
  }

  #paged(res: ServerResponse, url: URL, items: unknown[]) {
    const perPage = Number(url.searchParams.get('per_page') ?? 20);
    const page = Number(url.searchParams.get('page') ?? 1);
    const slice = items.slice((page - 1) * perPage, page * perPage);
    const more = page * perPage < items.length;
    this.#send(res, 200, slice, this.omitNextPage ? {} : { 'x-next-page': more ? String(page + 1) : '' });
  }

  async #handle(req: IncomingMessage, res: ServerResponse): Promise<void> {
    const chunks: Buffer[] = [];
    for await (const chunk of req) chunks.push(chunk as Buffer);
    const body = Buffer.concat(chunks);
    const url = new URL(req.url!, this.url);
    this.requests.push({ method: req.method!, url: req.url!, headers: req.headers, body: body.toString('utf8') });

    for (const override of this.overrides) if (override(req, res, url)) return;

    if (url.pathname.startsWith(`/${PROJECT}.git/`)) return this.#git(req, res, url, body);

    const prefix = `/api/v4/projects/${encodeURIComponent(PROJECT)}`;
    if (!url.pathname.startsWith(prefix)) return this.#send(res, 404, { message: 'not found' });
    if (req.headers['private-token'] !== TOKEN) return this.#send(res, 401, { message: '401 Unauthorized' });
    if (this.autoProcess) this.process();
    const path = url.pathname.slice(prefix.length);

    if (req.method === 'GET' && path === '/repository/branches') {
      return this.#paged(res, url, this.branches().map((name) => ({ name })));
    }
    const branch = /^\/repository\/branches\/(.+)$/.exec(path);
    if (req.method === 'GET' && branch) {
      const head = this.branchHead(decodeURIComponent(branch[1]!));
      return head ? this.#send(res, 200, { name: decodeURIComponent(branch[1]!), commit: { id: head } }) : this.#send(res, 404, {});
    }
    if (path === '/merge_requests' && req.method === 'GET') {
      const source = url.searchParams.get('source_branch');
      const target = url.searchParams.get('target_branch');
      const state = url.searchParams.get('state');
      const listed = this.mrs
        .filter((mr) => this.ignoreFilters || (mr.source === source && mr.target === target && mr.state === state))
        .map((mr) => this.#mrJson(mr));
      return this.#paged(res, url, [...listed, ...this.rawMrs]);
    }
    if (path === '/merge_requests' && req.method === 'POST') {
      const payload = JSON.parse(body.toString('utf8')) as { source_branch: string; target_branch: string };
      if (this.mrs.some((m) => m.state === 'opened' && m.sourceProject === this.projectId && m.source === payload.source_branch && m.target === payload.target_branch)) {
        return this.#send(res, 409, { message: 'Another open merge request already exists for this source branch' });
      }
      const mr = this.addMr({ source: payload.source_branch, target: payload.target_branch, processed: this.autoProcess });
      if (this.loseCreateResponse) return void req.socket.destroy();
      return this.#send(res, 201, this.#mrJson(mr));
    }
    const one = /^\/merge_requests\/(\d+)(\/.*)?$/.exec(path);
    if (one && req.method === 'GET') {
      const mr = this.mrs.find((m) => m.iid === Number(one[1]));
      if (!mr) return this.#send(res, 404, {});
      switch (one[2]) {
        case undefined:
          return this.#send(res, 200, this.#mrJson(mr));
        case '/pipelines':
          return this.#paged(res, url, this.pipelines.map((p) => ({ id: p.id, sha: p.sha, status: p.status ?? 'success' })));
        case '/approvals':
          return this.#send(res, 200, this.approvals);
        case '/discussions':
          return this.#paged(res, url, this.discussions);
      }
    }
    const jobs = /^\/pipelines\/(\d+)\/jobs$/.exec(path);
    if (jobs && req.method === 'GET') {
      return this.#paged(res, url, this.pipelines.find((p) => p.id === Number(jobs[1]))?.jobs ?? []);
    }
    const bridges = /^\/pipelines\/(\d+)\/bridges$/.exec(path);
    if (bridges && req.method === 'GET') {
      return this.#paged(res, url, this.pipelines.find((p) => p.id === Number(bridges[1]))?.bridges ?? []);
    }
    return this.#send(res, 404, { message: 'not found' });
  }

  #git(req: IncomingMessage, res: ServerResponse, url: URL, body: Buffer): void {
    const expected = `Basic ${Buffer.from(`oauth2:${TOKEN}`).toString('base64')}`;
    if (req.headers.authorization !== expected) {
      res.writeHead(401, { 'www-authenticate': 'Basic realm="synthetic"' });
      return void res.end();
    }
    const child = spawn('git', ['http-backend'], {
      env: {
        PATH: process.env['PATH']!,
        HOME: this.root,
        GIT_CONFIG_NOSYSTEM: '1',
        GIT_PROJECT_ROOT: this.root,
        GIT_HTTP_EXPORT_ALL: '1',
        REMOTE_USER: 'oauth2',
        REQUEST_METHOD: req.method!,
        PATH_INFO: url.pathname,
        QUERY_STRING: url.search.slice(1),
        CONTENT_TYPE: req.headers['content-type'] ?? '',
        CONTENT_LENGTH: String(body.length),
        ...(req.headers['content-encoding'] ? { HTTP_CONTENT_ENCODING: req.headers['content-encoding'] } : {}),
      },
    });
    const out: Buffer[] = [];
    child.stdout.on('data', (c: Buffer) => out.push(c));
    child.stdin.on('error', () => {});
    child.stdin.end(body);
    child.on('close', () => {
      const raw = Buffer.concat(out);
      const split = raw.indexOf('\r\n\r\n');
      const head = raw.subarray(0, split).toString().split('\r\n');
      const headers: Record<string, string> = {};
      let status = 200;
      for (const line of head) {
        const [key, ...rest] = line.split(': ');
        if (key!.toLowerCase() === 'status') status = Number(rest.join(': ').split(' ')[0]);
        else headers[key!] = rest.join(': ');
      }
      res.writeHead(status, headers);
      res.end(raw.subarray(split + 4));
    });
  }
}

/** A disposable working copy with one commit on `main`, pushed to the fake as the initial state. */
export function seedWorkingCopy(fake: FakeGitLabServer, home: string): { root: string; git: (...args: string[]) => string } {
  mkdirSync(home, { recursive: true });
  writeFileSync(join(home, '.gitconfig'), '[user]\n  name = Synthetic\n  email = synthetic@example.invalid\n');
  const env = { PATH: process.env['PATH']!, HOME: home, GIT_CONFIG_NOSYSTEM: '1', TMPDIR: tmpdir() };
  const root = realpathSync(mkdtempSync(join(tmpdir(), 'delivery-s5-wc-')));
  const git = (...args: string[]) => execFileSync('git', args, { cwd: root, env, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
  git('init', '-q', '-b', 'main');
  writeFileSync(join(root, 'a.txt'), 'one\n');
  git('add', '.');
  git('commit', '-q', '-m', 'initial');
  git('push', '-q', fake.bare, 'main');
  return { root, git };
}
