import { describe, expect, it } from 'vitest';
import { passing } from '../src/adapters/fake/fakes.js';
import { type Evidence, evaluateReadiness } from '../src/domain/readiness.js';

const current = { revision: 'abc', target: 'main' };
const base = passing(current);
const evaluate = (change: Partial<Evidence>) => evaluateReadiness({ ...base, ...change }, current);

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
    ['no pipeline', { jobs: [] }],
    ['unknown requiredness', { jobs: [{ name: 'x', requiredness: 'unknown', status: 'failed' }] }],
    ['skipped required job', { jobs: [{ name: 'x', requiredness: 'required', status: 'skipped' }] }],
    ['unknown approvals', { approvals: { required: null, given: 1 } }],
    ['missing approval', { approvals: { required: 1, given: 0 } }],
    ['open discussion', { discussions: [{ id: '1', resolvable: true, resolved: false }] }],
  ])('blocks on %s', (_name, change) => {
    expect(evaluate(change).result).not.toBe('ready');
  });

  it('keeps a failed optional job as a warning', () => {
    const readiness = evaluate({ jobs: [{ name: 'lint', requiredness: 'optional', status: 'failed' }] });
    expect(readiness.result).toBe('ready');
    expect(readiness.warnings).toHaveLength(1);
  });

  it('ignores comments that cannot be resolved', () => {
    expect(evaluate({ discussions: [{ id: '1', resolvable: false, resolved: false }] }).result).toBe('ready');
  });

  it('turns a failed required job into a correction item', () => {
    const readiness = evaluate({ jobs: [{ name: 'unit', requiredness: 'required', status: 'failed' }] });
    expect(readiness.actionable).toHaveLength(1);
  });
});
