/** S6.5: a composition mistake, an uncontained adapter slipping in, is refused even if `contained()` is wrong. */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const answer = vi.hoisted(() => ({ value: undefined as unknown }));
vi.mock('../src/adapters/agent/contained.js', async (importOriginal) => {
  const original = await importOriginal<typeof import('../src/adapters/agent/contained.js')>();
  return { ...original, contained: (options: Parameters<typeof original.contained>[0]) => (answer.value ? answer.value : original.contained(options)) };
});

import { Lab } from './real-helpers.js';

let lab: Lab;
beforeEach(async () => {
  lab = await Lab.create();
});
afterEach(async () => {
  answer.value = undefined;
  await lab.dispose();
});

describe('defense in depth around contained()', () => {
  it('refuses an uncontained agent when allowUncontained is not set', async () => {
    answer.value = { agent: {}, checks: [{ name: 'x', command: ['true'] }], contained: false };
    await expect(lab.compose(lab.agentScenario(), lab.config({ allowUncontained: false }), { sandboxAvailable: true })).rejects.toThrow(/uncontained agent was composed/);
  });

  it('refuses a contained composition in which one check was left without its launcher', async () => {
    answer.value = { agent: {}, checks: [{ name: 'x', command: ['true'] }], contained: true };
    await expect(lab.compose(lab.agentScenario(), lab.config({ allowUncontained: false }), { sandboxAvailable: true })).rejects.toThrow(/check is not contained/);
  });
});
