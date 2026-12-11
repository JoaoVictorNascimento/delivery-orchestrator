/**
 * Live state from the server. Every connection starts with the full state, so
 * reconnecting recovers whatever was missed. Anything but `live` means the
 * state on screen may be out of date.
 */
import type { StateSnapshot } from '../../../src/server/api.js';

export type ConnectionStatus = 'connecting' | 'live' | 'disconnected' | 'unauthorized';

/** NFR-07: stale state is flagged within seconds. The server sends a heartbeat every second. */
export const SILENCE_MS = 3000;

export interface ConnectionOptions {
  readonly token: string;
  readonly onState: (snapshot: StateSnapshot) => void;
  readonly onStatus: (status: ConnectionStatus) => void;
  /** Silence longer than this means the connection is lost. */
  readonly silenceMs?: number;
  readonly retryMs?: number;
  readonly fetch?: typeof fetch;
}

/** Splits a server-sent event stream into complete messages. */
export function parseEvents(buffer: string): { events: { event: string; data: string }[]; rest: string } {
  const blocks = buffer.split('\n\n');
  const rest = blocks.pop() ?? '';
  const events = blocks.map((block) => {
    const lines = block.split('\n');
    const field = (name: string) =>
      lines
        .filter((line) => line.startsWith(`${name}: `))
        .map((line) => line.slice(name.length + 2))
        .join('\n');
    return { event: field('event'), data: field('data') };
  });
  return { events, rest };
}

export function connect(options: ConnectionOptions): () => void {
  const { token, onState, onStatus, silenceMs = SILENCE_MS, retryMs = 1000 } = options;
  const request = options.fetch ?? fetch.bind(globalThis);
  let stopped = false;
  let abort = new AbortController();
  let wake: (() => void) | undefined;
  let retry: ReturnType<typeof setTimeout> | undefined;

  const run = async () => {
    onStatus('connecting');
    let delay = retryMs;
    while (!stopped) {
      abort = new AbortController();
      let silence: ReturnType<typeof setTimeout> | undefined;
      const heard = () => {
        clearTimeout(silence);
        silence = setTimeout(() => abort.abort(), silenceMs);
      };
      try {
        heard();
        const response = await request('/api/events', {
          headers: { authorization: `Bearer ${token}` },
          signal: abort.signal,
        });
        if (response.status === 401) {
          onStatus('unauthorized');
          return;
        }
        if (!response.ok || !response.body) throw new Error(`stream refused: ${response.status}`);
        const reader = response.body.getReader();
        const decoder = new TextDecoder();
        let buffer = '';
        let current = false; // a heartbeat alone does not make old state current
        for (;;) {
          const { value, done } = await reader.read();
          if (done) break;
          heard();
          const parsed = parseEvents(buffer + decoder.decode(value, { stream: true }));
          buffer = parsed.rest;
          for (const { event, data } of parsed.events) {
            if (event === 'state') {
              onState(JSON.parse(data) as StateSnapshot);
              current = true;
              delay = retryMs;
            }
            if (current) onStatus('live');
          }
        }
      } catch {
        // Reported below; the next attempt starts over with the full state.
      } finally {
        clearTimeout(silence);
        abort.abort();
      }
      if (stopped) return;
      onStatus('disconnected');
      await new Promise<void>((resolve) => {
        wake = resolve;
        retry = setTimeout(resolve, delay);
      });
      delay = Math.min(delay * 2, 5000);
    }
  };
  void run();

  return () => {
    stopped = true;
    clearTimeout(retry);
    wake?.();
    abort.abort();
  };
}
