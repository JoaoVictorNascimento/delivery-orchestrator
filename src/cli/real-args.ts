import { parseArgs } from 'node:util';
import { DEFAULT_PORT } from '../server/serve.js';

export interface RealArgs {
  readonly command: 'start' | 'serve';
  readonly config: string;
  readonly port: number;
}

/**
 * Strict: an option that is not listed is refused, so a credential offered as
 * `--token` never reaches the program. Returns undefined for any misuse.
 */
export function parseRealArgs(argv: readonly string[]): RealArgs | undefined {
  let parsed;
  try {
    parsed = parseArgs({ args: [...argv], options: { config: { type: 'string' }, port: { type: 'string' } }, allowPositionals: true, strict: true });
  } catch {
    return undefined;
  }
  const { values, positionals } = parsed;
  const [command, ...extra] = positionals;
  const port = values.port === undefined ? DEFAULT_PORT : Number(values.port);
  if (!values.config || extra.length > 0 || (command !== 'start' && command !== 'serve')) return undefined;
  if (!Number.isInteger(port) || port < 1 || port > 65535 || (command === 'start' && values.port !== undefined)) return undefined;
  return { command, config: values.config, port };
}
