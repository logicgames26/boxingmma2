// Decides whether a commit on main arrived through a merged pull request.
// Reads the JSON body of GET /repos/{repo}/commits/{sha}/pulls on stdin and the
// commit SHA in $SHA. Exit 0 = accept, 1 = reject. Pure decision, no network,
// so it can be tested offline (test/check_main_pr.test.mjs).
//
// Only a PR that is merged AND whose merge_commit_sha is exactly this commit counts.
// An open PR whose branch was pushed straight to main is associated with the commit
// but has no merged_at, so it is rejected.
import { readFileSync } from 'node:fs';

export function acceptsCommit(body, sha) {
  return Array.isArray(body) && !!sha &&
    body.some(x => x && x.merged_at && x.merge_commit_sha === sha);
}

if (/check-main-pr\.mjs$/.test(process.argv[1] || '')) {
  let body;
  try { body = JSON.parse(readFileSync(0, 'utf8')); } catch { body = null; }
  process.exit(acceptsCommit(body, process.env.SHA) ? 0 : 1);
}
