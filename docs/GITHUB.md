# How this repo is protected, and what actually enforces it

Written 2026-12-13 after testing it rather than assuming it.

## The rule

`main` accepts only work that arrived through a merged pull request, and a PR is reviewed by
someone who is not its author. Human merges only until the reviewer seat has logged ten clean
verdicts.

## What GitHub enforces

| Control | State | Blocks a direct push? |
|---|---|---|
| Branch protection on `main` | **on** | **No** |
| Require pull request before merging | on | No |
| Required approvals | 0 (solo author) | No |
| Dismiss stale reviews on new commits | on | No |
| Force pushes | disabled | Yes |
| Deleting `main` | disabled | Yes |
| `enforce_admins` | on | **No** |
| Workflow `main accepts only merged PRs` | on | No — it reports after the fact |

**Why protection does not refuse the push.** The repo owner has admin rights, and GitHub Free
lets an admin bypass protection on their own repo even with `enforce_admins` enabled. Tested
directly: with protection on, `enforce_admins` on, and PRs required, a dry-run push from a branch
straight to `main` was **accepted**. Making the repo public did not change that.

## What does

Nothing refuses the push. The workflow in `.github/workflows/protect-main.yml` runs on every
push to `main`, asks the API whether the commit came through a pull request, and fails loudly if
it did not. A bypass is now a red X on the commit instead of a silent success.

That is the honest ceiling on a personal repo with one owner. If it ever needs to be a real wall,
the way is a second account with write access and **no** admin — then protection applies to it
properly — or moving the fleet's pushes to a bot account with `maintain` and not `admin`.

## For the agent fleet

`AGENTS.md` says every change lands as a PR. The workflow makes a breach visible; the ledger
makes it attributable. Neither is a lock, so the merge itself stays a human act.
