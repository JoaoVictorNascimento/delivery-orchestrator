/**
 * Loopback HTTP adapter (ADR-006, ADR-010). Every request must name this
 * server as its Host, every browser Origin must be this server, and every API
 * call needs the access token, which browsers never attach on their own.
 */
import { createHash, timingSafeEqual } from 'node:crypto';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { extname, join, relative, sep } from 'node:path';
import Fastify, { type FastifyReply } from 'fastify';
import { SCENARIO_IDS, type ScenarioId } from '../adapters/fake/scenarios.js';
import { DeliveryError } from '../domain/delivery.js';
import { type ApiError, type Command, FEEDBACK_MAX_LENGTH } from './api.js';
import { registerScreens } from './routes/index.js';
import { type ControlCenter, UnknownDelivery } from './control-center.js';

export const HOST = '127.0.0.1';
/** Paired with the client's silence limit (web/src/lib/connection.ts). */
export const HEARTBEAT_MS = 1000;
const MAX_UNREAD_BYTES = 4 * 1024 * 1024;

const SECURITY_HEADERS = {
  'content-security-policy':
    "default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; object-src 'none'; " +
    "base-uri 'none'; form-action 'none'; frame-ancestors 'none'",
  'x-content-type-options': 'nosniff',
  'x-frame-options': 'DENY',
  'referrer-policy': 'no-referrer',
  'cross-origin-resource-policy': 'same-origin',
  'cross-origin-opener-policy': 'same-origin',
  'cache-control': 'no-store',
};

const TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.woff2': 'font/woff2',
};

/** Reads the built web client once; requests are never turned into file paths. */
function loadAssets(directory: string): Map<string, { type: string; body: Buffer }> {
  const assets = new Map<string, { type: string; body: Buffer }>();
  for (const name of readdirSync(directory, { recursive: true, encoding: 'utf8' })) {
    const file = join(directory, name);
    const type = TYPES[extname(file)];
    if (type && statSync(file).isFile()) {
      assets.set(`/${relative(directory, file).split(sep).join('/')}`, { type, body: readFileSync(file) });
    }
  }
  return assets;
}

const fail = (reply: FastifyReply, status: number, code: ApiError['code'], message: string) =>
  reply.code(status).send({ code, message } satisfies ApiError);

const digest = (value: string) => createHash('sha256').update(value).digest();

const text = (maxLength: number) => ({ type: 'string', minLength: 1, maxLength, pattern: '\\S' });
const body = (properties: Record<string, object>) => ({
  type: 'object',
  properties,
  required: Object.keys(properties),
  additionalProperties: false,
});
const requestId = text(200);
const revision = { type: 'integer', minimum: 0 };
const COMMAND_BODIES: Record<Command['type'], object> = {
  'select-target': body({ requestId, branch: text(200) }),
  approve: body({ requestId }),
  reject: body({ requestId, feedback: text(FEEDBACK_MAX_LENGTH) }),
  'allow-more-corrections': body({ requestId }),
  resume: body({ revision }),
  reconcile: body({ revision }),
  cancel: body({ revision }),
  complete: body({ revision }),
};

export interface ServerOptions {
  readonly controlCenter: ControlCenter;
  readonly token: string;
  /** Directory with the built web client. */
  readonly webDirectory?: string;
  readonly port?: number;
  readonly heartbeatMs?: number;
}

export async function startServer(options: ServerOptions) {
  const { controlCenter, token, webDirectory, port = 0, heartbeatMs = HEARTBEAT_MS } = options;
  const expected = digest(`Bearer ${token}`);
  const assets = webDirectory ? loadAssets(webDirectory) : new Map<string, { type: string; body: Buffer }>();
  const app = Fastify({
    bodyLimit: 16 * 1024,
    forceCloseConnections: true,
    // A URL Fastify cannot parse never reaches the hooks, so it gets the same checks here.
    frameworkErrors: (_error, request, reply) => {
      reply.headers(SECURITY_HEADERS);
      const refusal = foreignHost(request.headers.host);
      if (refusal) return fail(reply, 403, 'forbidden', refusal);
      return fail(reply, 400, 'invalid', 'malformed URL');
    },
    ajv: { customOptions: { coerceTypes: false, removeAdditional: false } },
  });
  app.removeContentTypeParser('text/plain');

  /** A rebound DNS name reaches 127.0.0.1 but keeps its own Host. */
  function foreignHost(host: string | undefined): string | undefined {
    const address = app.server.address();
    const listening = typeof address === 'object' && address ? address.port : port;
    return host === `${HOST}:${listening}` || host === `localhost:${listening}` ? undefined : 'unexpected Host';
  }

  app.addHook('onRequest', async (request, reply) => {
    reply.headers(SECURITY_HEADERS);
    const { host, origin } = request.headers;
    const refusal = foreignHost(host);
    if (refusal) return fail(reply, 403, 'forbidden', refusal);
    if (origin !== undefined && origin !== `http://${host}`) {
      return fail(reply, 403, 'forbidden', 'unexpected Origin');
    }
    if (request.method !== 'GET' && request.method !== 'HEAD') {
      if (origin === undefined) return fail(reply, 403, 'forbidden', 'Origin is required');
      // A cross-site form cannot send this type without a preflight, which is never granted.
      if (request.headers['content-type']?.split(';')[0]?.trim().toLowerCase() !== 'application/json') {
        return fail(reply, 415, 'invalid', 'application/json is required');
      }
    }
  });

  app.setErrorHandler((error: Error & { statusCode?: number }, _request, reply) => {
    if (error instanceof UnknownDelivery) return fail(reply, 404, 'not-found', error.message);
    if (error instanceof DeliveryError) return fail(reply, 409, 'conflict', error.message);
    const status = error.statusCode ?? 500;
    if (status < 500) return fail(reply, status, 'invalid', error.message);
    console.error(error.message);
    return fail(reply, 500, 'failed', 'the command failed; check the delivery state');
  });

  const streams = new Set<() => void>();

  // Encapsulated, so the token check follows the routes and not the spelling of a URL.
  await app.register(
    async (api) => {
      api.addHook('onRequest', async (request, reply) => {
        if (!timingSafeEqual(digest(request.headers.authorization ?? ''), expected)) {
          return fail(reply, 401, 'unauthorized', 'missing or wrong access token');
        }
      });

      api.get('/snapshot', async () => controlCenter.snapshot());
      registerScreens(api);

      /** Each connection starts with the full state, so reconnecting recovers everything. */
      api.get('/events', (request, reply) => {
        reply.hijack();
        const stream = reply.raw;
        stream.writeHead(200, { ...SECURITY_HEADERS, 'content-type': 'text/event-stream; charset=utf-8' });
        let unsubscribe = () => {};
        let heartbeat: NodeJS.Timeout | undefined;
        const end = () => {
          clearInterval(heartbeat);
          unsubscribe();
          streams.delete(end);
          stream.end();
        };
        const send = (event: string, data: unknown) => {
          // A client that stopped reading is dropped; it gets the full state when it reconnects.
          if (stream.writableLength > MAX_UNREAD_BYTES) return void stream.destroy();
          stream.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
        };
        streams.add(end);
        request.raw.on('close', end);
        try {
          unsubscribe = controlCenter.subscribe((state) => send('state', state));
          heartbeat = setInterval(() => send('heartbeat', {}), heartbeatMs);
        } catch (error) {
          console.error('could not read state:', error instanceof Error ? error.message : error);
          end();
        }
      });

      api.post<{ Body: { scenario: ScenarioId } }>(
        '/deliveries',
        { schema: { body: body({ scenario: { type: 'string', enum: [...SCENARIO_IDS] } }) } },
        async (request, reply) => reply.code(201).send({ id: await controlCenter.start(request.body.scenario) }),
      );

      for (const [type, schema] of Object.entries(COMMAND_BODIES)) {
        api.post<{ Params: { id: string }; Body: object }>(
          `/deliveries/:id/${type}`,
          { schema: { body: schema } },
          async (request, reply) => {
            await controlCenter.command(request.params.id, { ...(request.body as object), type } as Command);
            return reply.code(204).send();
          },
        );
      }

      api.all('/*', async (_request, reply) => fail(reply, 404, 'not-found', 'no such endpoint'));
    },
    { prefix: '/api' },
  );

  // Client-side routes load the same page.
  app.get('/*', async (request, reply) => {
    let path: string;
    try {
      path = new URL(request.url, 'http://localhost').pathname;
    } catch {
      return fail(reply, 404, 'not-found', 'not found');
    }
    const asset = assets.get(path) ?? (extname(path) ? undefined : assets.get('/index.html'));
    if (!asset) return fail(reply, 404, 'not-found', 'not found');
    return reply.type(asset.type).send(asset.body);
  });

  app.addHook('preClose', async () => {
    for (const end of streams) end();
  });

  await app.listen({ host: HOST, port });
  const address = app.server.address() as { address: string; port: number };
  return { app, port: address.port, address: address.address, close: () => app.close() };
}
