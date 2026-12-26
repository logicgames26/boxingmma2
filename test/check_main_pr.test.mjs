// Offline tests for scripts/check-main-pr.mjs. Fixtures are trimmed copies of live
//   gh api repos/logicgames26/boxingmma2/commits/<sha>/pulls
// output (number, state, merged_at, merge_commit_sha kept).
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const script = fileURLToPath(new URL('../scripts/check-main-pr.mjs', import.meta.url));
const SHA_MERGED = '7749820182e82141dca8bb6882cea2546f473d58';
const SHA_OPEN = '63a1b72c2a461cc2e12ab26c684f6833344e0729';
const fx = n => readFileSync(new URL(`./fixtures/${n}`, import.meta.url), 'utf8');
const run = (input, sha) =>
  spawnSync(process.execPath, [script], { input, env: { ...process.env, SHA: sha } }).status;

test('merged PR whose merge commit is this SHA passes', () => {
  assert.equal(run(fx('pulls-7749820.json'), SHA_MERGED), 0);
});
test('open PR associated with the commit fails', () => {
  assert.equal(run(fx('pulls-63a1b72c.json'), SHA_OPEN), 1);
});
test('merged PR with a different merge commit fails', () => {
  assert.equal(run(fx('pulls-7749820.json'), SHA_OPEN), 1);
});
test('empty array fails', () => assert.equal(run('[]', SHA_MERGED), 1));
test('non-array error body fails', () => {
  assert.equal(run('{"message":"Not Found","status":"404"}', SHA_MERGED), 1);
  assert.equal(run('not json', SHA_MERGED), 1);
});
