import { describe, expect, it } from 'vitest';
import { createFakeWorld, passing, reviewFinding, silentReviewer } from '../src/adapters/fake/fakes.js';
import { Delivery, MAX_CORRECTION_CYCLES, REVIEW_WINDOW_MS } from '../src/application/orchestrator.js';
import { DeliveryError } from '../src/domain/delivery.js';
import { runDemo, SCENARIOS, scriptedDecider } from '../src/cli/demo.js';

function setup() {
  const world = createFakeWorld();
  const delivery = new Delivery('D-1', 'P-1', world.ports);
  return { ...world, delivery };
}

const requestId = (delivery: Delivery) => delivery.view().pendingRequest!.id;

async function published() {
  const world = setup();
  await world.delivery.start();
  await world.delivery.selectTarget(requestId(world.delivery), 'main');
  return world;
}

/** Publishes, then receives a review finding and waits for validation. */
async function awaitingCorrectionApproval() {
  const world = await published();
  world.gitlab.scripts = [reviewFinding, passing];
  await world.delivery.observe();
  return world;
}

describe('delivery', () => {
  it('waits for an explicit target and never pushes before it', async () => {
    const { delivery, repository } = setup();
    await delivery.start();
    expect(delivery.view().pendingRequest?.kind).toBe('select-target');
    expect(repository.pushed).toEqual([]);
    await expect(delivery.selectTarget(requestId(delivery), 'nope')).rejects.toThrow(DeliveryError);
    expect(delivery.view().state).toBe('AwaitingHuman');
  });

  it('publishes the developer content without a redundant approval', async () => {
    const { delivery, repository } = await published();
    expect(delivery.view().state).toBe('Monitoring');
    expect(repository.pushed).toHaveLength(1);
  });

  it('requires approval when the local review changed the content', async () => {
    const { delivery, agent, repository } = setup();
    agent.initialFindings = [{ id: 'L-1', summary: 'local finding' }];
    await delivery.start();
    await delivery.selectTarget(requestId(delivery), 'main');
    expect(delivery.view().pendingRequest?.kind).toBe('validate-correction');
    expect(repository.pushed).toEqual([]);
  });

  it('completes a feedback cycle on one merge request', async () => {
    const { delivery, repository, gitlab } = await awaitingCorrectionApproval();
    expect(repository.pushed).toHaveLength(1);
    await delivery.approve(requestId(delivery));
    await delivery.observe();
    expect(delivery.view().state).toBe('MergeReady');
    await delivery.complete();
    expect(delivery.view().state).toBe('Completed');
    expect(repository.pushed).toHaveLength(2);
    expect(gitlab.mergeRequestsCreated).toBe(1);
  });

  it('AC-03: rejection pushes nothing and asks again', async () => {
    const { delivery, repository, agent } = await awaitingCorrectionApproval();
    const first = requestId(delivery);
    await delivery.reject(first, 'still broken');
    expect(repository.pushed).toHaveLength(1);
    expect(agent.fixes.at(-1)?.feedback).toBe('still broken');
    expect(requestId(delivery)).not.toBe(first);
    await expect(delivery.approve(first)).rejects.toThrow(DeliveryError);
    expect(repository.pushed).toHaveLength(1);
  });

  it('AC-04: content changed before the decision invalidates approval', async () => {
    const { delivery, repository } = await awaitingCorrectionApproval();
    const first = requestId(delivery);
    repository.content += '\nunreviewed edit';
    await delivery.approve(first);
    expect(repository.pushed).toHaveLength(1);
    expect(delivery.view().events.map((e) => e.type)).toContain('ApprovalInvalidated');
    expect(requestId(delivery)).not.toBe(first);
    await delivery.approve(requestId(delivery));
    expect(repository.pushed).toHaveLength(2);
  });

  it('AC-04: a base revision change invalidates approval', async () => {
    const { delivery, repository } = await awaitingCorrectionApproval();
    repository.revision = 'someone-elses-commit';
    await delivery.approve(requestId(delivery));
    expect(repository.pushed).toHaveLength(1);
    expect(delivery.view().state).toBe('AwaitingHuman');
  });

  it('AC-04: content changed during commit is never pushed', async () => {
    const { delivery, repository } = await awaitingCorrectionApproval();
    const commit = repository.commit.bind(repository);
    repository.commit = async (authorized) => {
      repository.content += '\nrace';
      return commit(authorized);
    };
    await delivery.approve(requestId(delivery));
    expect(repository.pushed).toHaveLength(1);
    expect(delivery.view().state).toBe('Blocked');
  });

  it('applies a duplicated concurrent decision once', async () => {
    const { delivery, repository } = await awaitingCorrectionApproval();
    const id = requestId(delivery);
    const results = await Promise.allSettled([delivery.approve(id), delivery.approve(id)]);
    expect(results.map((r) => r.status)).toEqual(['fulfilled', 'rejected']);
    expect(repository.pushed).toHaveLength(2);
  });

  it('AC-06: a silent reviewer pauses the delivery, never succeeds', async () => {
    const { delivery, gitlab, clock } = await published();
    gitlab.scripts = [silentReviewer];
    await delivery.observe();
    expect(delivery.view().state).toBe('Monitoring');
    clock.time += REVIEW_WINDOW_MS;
    await delivery.observe();
    expect(delivery.view().state).toBe('Paused');
    await delivery.resume();
    expect(delivery.view().state).toBe('Monitoring');
  });

  it('does not complete when readiness went stale', async () => {
    const { delivery, gitlab } = await published();
    await delivery.observe();
    gitlab.scripts = [silentReviewer];
    await delivery.complete();
    expect(delivery.view().state).toBe('Monitoring');
  });

  it('asks for human reassessment at the correction cycle limit', async () => {
    const { delivery, gitlab } = await published();
    gitlab.scripts = [reviewFinding];
    for (let cycle = 0; cycle < MAX_CORRECTION_CYCLES; cycle += 1) {
      await delivery.observe();
      await delivery.approve(requestId(delivery));
    }
    await delivery.observe();
    expect(delivery.view().pendingRequest?.kind).toBe('allow-more-corrections');
    await delivery.allowMoreCorrections(requestId(delivery));
    await delivery.observe();
    expect(delivery.view().pendingRequest?.kind).toBe('validate-correction');
  });

  it('never pushes a commit built on an unapproved base', async () => {
    const { delivery, repository } = await awaitingCorrectionApproval();
    const commit = repository.commit.bind(repository);
    repository.commit = async (authorized) => {
      repository.revision = 'foreign-commit';
      return commit(authorized);
    };
    await delivery.approve(requestId(delivery));
    expect(repository.pushed).toHaveLength(1);
    expect(delivery.view().state).toBe('Blocked');
  });

  it('never pushes when checks validated other content', async () => {
    const { delivery, repository } = await awaitingCorrectionApproval();
    repository.runChecks = async () => ({ contentId: 'something-else', passed: true });
    repository.content += '\nlater edit';
    await delivery.approve(requestId(delivery));
    expect(repository.pushed).toHaveLength(1);
    expect(delivery.view().state).toBe('Blocked');
  });

  it('never publishes from another branch', async () => {
    const { delivery, repository } = setup();
    await delivery.start();
    repository.branch = 'main';
    await delivery.selectTarget(requestId(delivery), 'develop');
    expect(repository.pushed).toEqual([]);
    expect(delivery.view().state).toBe('Blocked');
  });

  it('blocks when the merge request does not match what was published', async () => {
    const { delivery, gitlab } = setup();
    const create = gitlab.createMergeRequest.bind(gitlab);
    gitlab.createMergeRequest = async (request) => ({ ...(await create(request)), headRevision: 'old' });
    await delivery.start();
    await delivery.selectTarget(requestId(delivery), 'main');
    expect(delivery.view().state).toBe('Blocked');
  });

  it.each(['Monitoring', 'MergeReady'])('pauses, recoverably, when a read fails in %s', async (from) => {
    const { delivery, gitlab } = await published();
    if (from === 'MergeReady') await delivery.observe();
    const read = gitlab.getEvidence.bind(gitlab);
    gitlab.getEvidence = async () => {
      throw new Error('ETIMEDOUT');
    };
    await delivery.observe();
    expect(delivery.view().state).toBe('Paused');
    gitlab.getEvidence = read;
    await delivery.resume();
    await delivery.observe();
    expect(delivery.view().state).toBe('MergeReady');
  });

  it('does not start a correction from complete()', async () => {
    const { delivery, gitlab, agent } = await published();
    await delivery.observe();
    gitlab.scripts = [reviewFinding];
    await delivery.complete();
    expect(delivery.view().state).toBe('Monitoring');
    expect(agent.fixes).toEqual([]);
  });

  it('blocks before publication when required checks fail', async () => {
    const { delivery, repository } = setup();
    repository.checksPass = false;
    await delivery.start();
    expect(delivery.view().state).toBe('Blocked');
    expect(repository.pushed).toEqual([]);
  });

  it('fails closed when an adapter outcome is unknown', async () => {
    const { delivery, repository } = setup();
    await delivery.start();
    repository.push = async () => {
      throw new Error('connection lost');
    };
    await expect(delivery.selectTarget(requestId(delivery), 'main')).rejects.toThrow('connection lost');
    expect(delivery.view().state).toBe('Blocked');
  });

  it('cancels without further external effects', async () => {
    const { delivery, repository } = await awaitingCorrectionApproval();
    const id = requestId(delivery);
    await delivery.cancel();
    await delivery.cancel();
    await expect(delivery.approve(id)).rejects.toThrow(DeliveryError);
    expect(repository.pushed).toHaveLength(1);
    expect(delivery.view().state).toBe('Cancelled');
  });
});

describe('AC-17 demo', () => {
  it.each(SCENARIOS)('runs the %s scenario with every line labelled', async (scenario) => {
    const lines: string[] = [];
    const result = await runDemo(scenario, scriptedDecider(scenario), (line) => lines.push(line));
    expect(result.state).toBe(scenario === 'silent-reviewer' ? 'Paused' : 'Completed');
    expect(lines.every((line) => line.startsWith('[SIMULATED]'))).toBe(true);
  });
});
