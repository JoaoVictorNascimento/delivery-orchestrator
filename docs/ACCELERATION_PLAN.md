# Acceleration Plan

**Status:** APPROVED by the product owner on 2026-12-11, excluding the optional narrower first release. S1 is authorized.

## Diagnosis

- About 92,000 words of Markdown and no product code. The only code is feasibility experiments and a static prototype.
- The remaining path is sequential: six more design investigations (M04.2–M04.7), then contracts (M05), then implementation (M06), then testing (M07). Nothing runs until late.
- Approval happens in layers: milestone, sub-milestone, scope authorization, each ADR, and separate acceptance and readiness records. M04.1 and its decisions needed two separate approvals.
- The same limits ("does not authorize...") are restated in many files, and every status change has to be propagated across them.
- H00 asks for Planner, Builder, Verifier, Integrator and evidence manifests regardless of task risk.

The safety concerns behind the process are real: a commit once landed in the wrong repository, child processes can read CLI logins, and advisory locks do not stop other writers. The plan keeps those gates and removes the ceremony around everything else.

## Change 1: build in vertical slices

Replace "design everything, then build" with slices that each end in something runnable. The M04.2–M04.6 questions are answered inside the slice that first needs them.

| Slice | Runnable result | Acceptance scenarios | Decided inside the slice | Size |
|---|---|---|---|---|
| S1 Walking skeleton | CLI runs a synthetic delivery with fake Git, GitLab and agent adapters: target choice, approval, rejection, merge-ready. CI on GitHub Actions. | AC-03, AC-04, AC-06, AC-17 (CLI) | Package layout | M |
| S2 Durability | Kill and resume; no duplicated effects; reconcile and unblock a Blocked delivery | AC-07, AC-08, AC-09 (fakes) | SQLite and transactions (M04.3, M04.4) | M |
| S3 Control center | Overview, Delivery Details, Action Center on live local state | AC-11, AC-16 | Local HTTP exposure, event delivery (part of M04.2, M04.5) | L |
| S4 Real local Git | Inspect, validate and commit in disposable repositories | AC-01 (local part), AC-10 | **Safety gate** (below) | M |
| S5 GitLab lab | Push, create or recover MR, monitor CI and discussions | AC-05, AC-07, AC-14, AC-15 | Credential handling | L |
| S6 One real agent | Review, fix and revalidate with one provider | AC-02 | Process supervision | L |
| S7 Complete P0 | Remaining providers (Cursor, Codex, Claude Code), learning, report, full PT-BR, usage capture, remaining screens | Remaining P0 | Retention (M04.6) | L |

S1 to S3 need no credentials and no remote writes, so no open security question blocks them. Round 2 and Round 3 experiments (`workflow_machine.py`, `checkpoint_recovery.py`, `guarded_push.py`, `reconcile_note.py`) are references for S1, S2 and S5, not production code.

**Safety gate before S4** (required, not optional): a short threat model covering repository identity (canonical root, Git common directory, branch, HEAD), every write path, credential exposure to child processes, and process lifetime; adversarial tests for wrong-root and stale-approval cases; one independent review. It is repeated for the new surface in S5 and S6.

## Change 2: process proportional to risk

| Risk | Examples | Required |
|---|---|---|
| Low | Docs, UI, pure domain code | One agent, CI green, owner reviews the PR |
| Medium | Persistence, API, adapters against fakes | Developer agent, tests, one review pass |
| High | Real Git or remote writes, credentials, process execution, approval binding | Threat-model entry, adversarial tests, independent reviewer, explicit owner approval |

Rules:

1. One authorization per slice covers code, declared dependencies, tests and commits on a branch. Push, merge, real remote operations and credentials still need a separate yes.
2. Merging the PR is the acceptance. No new acceptance, readiness or review documents.
3. Status lives only in `ROADMAP.md`.
4. An ADR is written only for a choice that is expensive to reverse, in one page.
5. Existing documents are frozen as reference. They are updated only when behavior actually changes.
6. H00's multi-agent flow is used for high-risk work or truly independent parallel tasks.

## Decisions D-01 to D-09

Accepted on 2026-12-11, with a Claude adapter added to D-07. [POC-30](research/poc-results/POC-30-claude-code-execution.md) probed Claude Code; isolation and credential containment remain unverified. It is the recommended first real agent for S6.

## Optional: narrower first release (changes the PRD)

The PRD marks learning, multiple providers, full bilingual UI, usage capture and 13 screens as part of the baseline. For a faster first usable version, ship after S6 with one provider, three screens and EN-US (translation keys from the start), and deliver S7 afterwards. This needs an explicit owner decision because it moves P0 requirements.

## First week of work

1. Plan approved.
2. One PR: update `ROADMAP.md` and `AGENTS.md` to the slice model and the risk tiers.
3. Start S1: TypeScript package, Vitest, CI, Delivery state machine and approval binding from the accepted M03 invariants.

## How to tell it is working

- A runnable demo exists at the end of S1.
- Each slice merges with passing tests for its acceptance scenarios.
- Documentation changes are a small share of each PR.
