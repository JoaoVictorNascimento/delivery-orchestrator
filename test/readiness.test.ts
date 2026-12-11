import { describe, expect, it } from 'vitest';
import { passing } from '../src/adapters/fake/fakes.js';
import { type CiJob, type Evidence, evaluateReadiness } from '../src/domain/readiness.js';

const current = { revision: 'abc', target: 'main' };
const base = passing(current);
const evaluate = (change: Partial<Evidence>) => evaluateReadiness({ ...base, ...change }, current);

const jobs = (requiredness: CiJob['requiredness'], status: CiJob['status']): Partial<Evidence> => ({
  pipeline: { revision: 'abc', jobs: [{ name: 'x', requiredness, status }] },
});

describe('merge readiness', () => {
  it('is ready only with complete positive evidence', () => {
    expect(evaluate({}).result).toBe('ready');
  });

  it.each<[string, Partial<Evidence>]>([
    ['other revision', { revision: 'old' }],
    ['other target', { target: 'develop' }],
    ['unknown mergeability', { mergeable: 'unknown' }],
    ['not mergeable', { mergeable: 'no' }],
    ['review of another revision', { review: { status: 'passed', revision: 'old', findings: [] } }],
    ['no pipeline', { pipeline: null }],
    ['empty pipeline', { pipeline: { revision: 'abc', jobs: [] } }],
    ['pipeline of an older revision', { pipeline: { revision: 'old', jobs: base.pipeline!.jobs } }],
    ['unknown requiredness', jobs('unknown', 'failed')],
    ['skipped required job', jobs('required', 'skipped')],
    ['unknown required approvals', { approvals: { revision: 'abc', required: null, given: 1 } }],
    ['unknown given approvals', { approvals: { revision: 'abc', required: 0, given: null } }],
    ['approvals of an older revision', { approvals: { revision: 'old', required: 1, given: 1 } }],
    ['missing approval', { approvals: { revision: 'abc', required: 1, given: 0 } }],
    ['unavailable discussions', { discussions: null }],
    ['open discussion', { discussions: [{ id: '1', resolvable: true, resolved: false }] }],
  ])('blocks on %s', (_name, change) => {
    expect(evaluate(change).result).not.toBe('ready');
  });

  it('keeps a failed optional job as a warning', () => {
    const readiness = evaluate(jobs('optional', 'failed'));
    expect(readiness.result).toBe('ready');
    expect(readiness.warnings).toHaveLength(1);
  });

  it('ignores comments that cannot be resolved', () => {
    expect(evaluate({ discussions: [{ id: '1', resolvable: false, resolved: false }] }).result).toBe('ready');
  });

  it('turns a failed required job into a correction item', () => {
    const readiness = evaluate(jobs('required', 'failed'));
    expect(readiness.actionable).toHaveLength(1);
  });
});
