/** Composes the control center: store, coordinator, HTTP server and polling. */
import { randomBytes } from 'node:crypto';
import { existsSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { SqliteStore } from '../adapters/sqlite/store.js';
import { ControlCenter, type RealBackend } from './control-center.js';
import { HOST, startServer } from './http.js';

export const DEFAULT_PORT = 4319;

/**
 * A new token for every start, held in memory and printed once in the link. It is
 * never written to the data directory, so a process of the same user (an agent
 * child, say) finds no file to read; ADR-010 and docs/security/S6_THREAT_MODEL.md.
 */
export const newAccessToken = (): string => randomBytes(32).toString('hex');

/** Tokens written by earlier versions must not linger as a readable credential. */
export function removeLegacyToken(directory: string): void {
  rmSync(join(directory, 'access-token'), { force: true });
}

export interface ServeOptions {
  readonly directory: string;
  readonly port?: number;
  readonly webDirectory?: string;
  readonly pollMs?: number;
  /** Real adapters instead of synthetic worlds. */
  readonly real?: RealBackend;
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
    const controlCenter = new ControlCenter(directory, store, undefined, options.real);
    removeLegacyToken(directory);
    const token = newAccessToken();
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
