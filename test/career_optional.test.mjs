import test from 'node:test';
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
const hooks = registerHooks({ resolve(specifier, context, nextResolve) {
  return nextResolve(specifier === '/vendor/sim/sim.js'
    ? new URL('../vendor/sim/sim.js', import.meta.url).href : specifier, context);
} });
const { careerUI } = await import('../src/career_ui.js');
hooks.deregister();

test('career UI remains inert when its optional root is absent', () => {
  const previous = globalThis.document;
  globalThis.document = {
    getElementById: () => null,
    querySelectorAll: () => [],
  };
  try {
    assert.doesNotThrow(() => careerUI.init({ startFight() {}, showMenu() {} }));
    assert.doesNotThrow(() => careerUI.refreshMenuButtons());
  } finally {
    globalThis.document = previous;
  }
});
