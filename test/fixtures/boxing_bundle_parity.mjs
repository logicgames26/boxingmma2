// Isolate the opening-tempo change in memory, without modifying the engine on disk.
// A separate process is required because ESM imports are cached before test bodies run.
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';

const aiUrl = new URL('../../workspace/sim/src/ai.js', import.meta.url).href;
const tempoLine = 'gate *= OPENING_BOXING_AGGRESSION_MULT;';
let hookApplications = 0;
registerHooks({
  load(url, context, nextLoad) {
    const loaded = nextLoad(url, context);
    if (url !== aiUrl) return loaded;
    const code = String(loaded.source);
    assert.equal(code.split(tempoLine).length, 2, 'expected exactly one opening-tempo gate');
    hookApplications++;
    return { ...loaded, source: code.replace(tempoLine, 'gate *= 1;') };
  },
});

const SRC = await import('../../workspace/sim/index.js');
const BUNDLE = await import('../../vendor/sim/sim.js');
assert.equal(hookApplications, 1, 'opening-tempo loader did not intercept the source AI module');
const ids = Object.keys(SRC.ROSTER);
function fighter(record, side) {
  const ratings = SRC.ratingsFromStats(record.stats, { reachScale: record.reachScale });
  return { name: record.id, ratings, style: record.style, behavior: undefined, quirks: record.quirks, side };
}
function firstRound(M, seed) {
  const result = M.simulateFight(fighter(SRC.ROSTER[ids[0]], 'red'), fighter(SRC.ROSTER[ids[1]], 'blue'),
    SRC.DEFAULT_RULES_BOXING, seed);
  return {
    events: result.events.filter((e) => e.round === 1),
    red: result.roundSummaries[0].red,
    blue: result.roundSummaries[0].blue,
    judgeCount: result.roundSummaries[0].cards.length,
  };
}
const comparisons = [1, 99999].map((seed) => ({ seed, source: firstRound(SRC, seed), bundle: firstRound(BUNDLE, seed) }));
console.log(JSON.stringify({ hookApplications, comparisons }));
