/** Composes the control center: store, coordinator, HTTP server and polling. */
import { randomBytes } from 'node:crypto';
import { chmodSync, existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { SqliteStore } from '../adapters/sqlite/store.js';
import { ControlCenter } from './control-center.js';
import { HOST, startServer } from './http.js';

export const DEFAULT_PORT = 4319;

/**
 * Kept in the private data directory, so that an open tab can reconnect after a
 * restart. Whoever can read it can already change the delivery database.
 */
export function accessToken(directory: string): string {
  const file = join(directory, 'access-token');
  let token = existsSync(file) ? readFileSync(file, 'utf8').trim() : '';
  if (!/^[0-9a-f]{64}$/.test(token)) {
    token = randomBytes(32).toString('hex');
    writeFileSync(file, `${token}\n`, { mode: 0o600 });
  }
  chmodSync(file, 0o600);
  return token;
}

export interface ServeOptions {
  readonly directory: string;
  readonly port?: number;
  readonly webDirectory?: string;
  readonly pollMs?: number;
}

export async function serve(options: ServeOptions) {
  const {
    directory,
    port = DEFAULT_PORT,
    webDirectory = fileURLToPath(new URL('../web', import.meta.url)),
    pollMs = 3000,
  } = options;
  if (!existsSync(join(webDirectory, 'index.html'))) {
    throw new Error(`the web client is not built (${webDirectory}); run: pnpm run build`);
  }
  const store = new SqliteStore(directory);
  try {
    const controlCenter = new ControlCenter(directory, store);
    const token = accessToken(directory);
    const server = await startServer({ controlCenter, token, webDirectory, port });
    const poller = setInterval(
      () => controlCenter.poll().catch((error: unknown) => console.error('poll failed:', error instanceof Error ? error.message : error)),
      pollMs,
    );
    return {
      /** The token travels in the fragment, which is never sent to a server. */
      url: `http://${HOST}:${server.port}/#token=${token}`,
      async close() {
        clearInterval(poller);
        await server.close();
        await controlCenter.idle();
        store.close();
      },
    };
  } catch (error) {
    store.close();
    throw error;
  }
}
