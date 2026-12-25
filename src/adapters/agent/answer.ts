/** Reading what a provider answered, shared by every provider. Moved out of claude.ts in S7.0. */
import type { NormalizedUsage } from '../../application/ports.js';
import type { Finding } from '../../domain/readiness.js';
import { AgentFailure } from './errors.js';
import { clean, MAX_FINDINGS, MAX_SUMMARY } from './prompt.js';

const object = (value: unknown): Record<string, unknown> | undefined =>
  typeof value === 'object' && value !== null && !Array.isArray(value) ? (value as Record<string, unknown>) : undefined;

/** Accepts only the documented shape; anything else is a failure, not "no findings". */
export function parseFindings(stdout: string): readonly Finding[] {
  const fail = (why: string): never => {
    throw new AgentFailure(`the review answer is not usable: ${why}`);
  };
  let outer: unknown;
  try {
    outer = JSON.parse(stdout);
  } catch {
    return fail('not JSON');
  }
  const envelope = object(outer) ?? fail('not an object');
  let payload: unknown = envelope['structured_output'] ?? (envelope['findings'] === undefined ? undefined : envelope);
  if (payload === undefined && typeof envelope['result'] === 'string') {
    try {
      payload = JSON.parse(envelope['result']);
    } catch {
      return fail('result is not JSON');
    }
  }
  const findings = object(payload)?.['findings'];
  if (!Array.isArray(findings)) return fail('no findings list');
  if (findings.length > MAX_FINDINGS) return fail('too many findings');
  const seen = new Set<string>();
  return findings.map((entry: unknown) => {
    const item = object(entry);
    if (!item || typeof item['id'] !== 'string' || typeof item['summary'] !== 'string') return fail('malformed finding');
    const id = clean(item['id'], 100).trim();
    const summary = clean(item['summary'], MAX_SUMMARY).trim();
    if (!id || !summary || seen.has(id)) return fail('empty or duplicate finding');
    seen.add(id);
    return { id, summary };
  });
}

const MAX_RAW_USAGE_BYTES = 8 * 1024;
const count = (value: unknown): number | null => (typeof value === 'number' && Number.isFinite(value) && value >= 0 ? value : null);

/**
 * What the Claude Code JSON answer says about usage and model. Never throws and
 * never invents: a missing or malformed answer gives nulls, not zeros.
 */
export function parseClaudeUsage(stdout: string): { model: string | null; rawUsage: unknown; usage: NormalizedUsage | null } {
  const none = { model: null, rawUsage: null, usage: null };
  let envelope: Record<string, unknown> | undefined;
  try {
    envelope = object(JSON.parse(stdout));
  } catch {
    return none;
  }
  if (!envelope) return none;
  const raw = object(envelope['usage']);
  const cost = count(envelope['total_cost_usd']);
  const modelUsage = object(envelope['modelUsage']);
  const model = typeof envelope['model'] === 'string' ? clean(envelope['model'], 100) : modelUsage ? (Object.keys(modelUsage)[0]?.slice(0, 100) ?? null) : null;
  if (!raw && cost === null) return { ...none, model };
  const rawUsage = raw && JSON.stringify(raw).length <= MAX_RAW_USAGE_BYTES ? raw : null;
  return {
    model,
    rawUsage,
    usage: {
      inputTokens: count(raw?.['input_tokens']),
      outputTokens: count(raw?.['output_tokens']),
      cacheReadTokens: count(raw?.['cache_read_input_tokens']),
      cacheWriteTokens: count(raw?.['cache_creation_input_tokens']),
      costUsd: cost,
    },
  };
}
