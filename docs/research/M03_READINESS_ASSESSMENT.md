# M03 Readiness Assessment

**Date:** 2026-11-26. **Status:** Historical readiness assessment, superseded by the explicit product-owner decision recorded in [M02.1 acceptance](M02_1_ACCEPTANCE.md).

## Historical recommendation (superseded)

At the time this assessment was written, the evidence supported domain modeling but not a claim that feasibility was fully closed or production-ready. The product owner has since accepted M02.1 with deferred risks and authorized M03. The corrected unit-test pipelines passed; other failure/recovery scenarios and corporate integration remain untested.

The assessment's recommendation is superseded. Its evidence limitations remain relevant to M03 and are carried into the acceptance record.

## Round 3 evidence

- A new private personal GitLab.com project was created and isolated from the product repository. Its exact identity is stored in a mode-0600 local manifest; the app is outside the product repository.
- `main`, `develop`, `release/1.0.0`, and an experimental branch were pushed only after verifying the approved commit/tree and effective destination.
- A real MR was created and left open/unmerged. MR fields, diff refs, a push pipeline and an MR pipeline were read.
- A general note, inline discussion, reply, resolution/reopen, reviewer completion note and SHA-specific commit status were exercised. A stale prior-SHA completion was not reused.
- Baseline CI passed on all four jobs. A CI reviewer failure caused by missing `git` in the Alpine image was diagnosed and fixed without weakening checks; the corrected pipeline passed.
- A controlled subtotal defect made four unit tests fail in a real MR pipeline. The job trace matched the local failure. A correction was locally validated, pushed, and its new five-job MR pipeline passed. A second controlled missing-quantity-guard defect made two tests fail, was flagged by the local deterministic reviewer, then corrected; its final five-job pipeline also passed on the new head SHA.
- A successful real note write with its acknowledgement intentionally discarded was reconciled after process restart with no duplicate.
- Project approvals require zero approvals and have no configured rules/approvers. The API's `approved=true` is not human approval in this configuration.

See individual [Round 3 POC reports](poc-results/) and the [Round 3 summary](ROUND_3_SUMMARY.md) for classifications and limits.

## Evidence that remains open

- Corporate GitLab host, project schema, permissions, approval configuration, and corporate reviewer are untested and remain separate from the personal lab.
- GitLab approval reset, independent approver, mandatory discussion resolution, retry, cancellation, merged-results pipeline, merge train, and the remainder of the controlled failure matrix were not exercised.
- Full workflow state-machine restart and all missing/failure/outdated reviewer completion states are not implemented or proven.
- Four Delivery Skill files were found and read in Downloads; native installation, Cursor/Codex invocation, and portability were not demonstrated.
- Provider token-cache semantics, Codex App Server/SDK, and other Round 2 gaps remain as reported in the Round 2 summary.

## Domain-modeling boundary

The evidence supports keeping workflow state, exclusive workspace ownership, approval bound to a Git tree, immutable commit verification, checkpoint identity, external-effect identity, generic skill result, project-scoped knowledge, and nullable provider usage as candidate domain concepts. It does not support hard-coding corporate GitLab field schemas, a corporate reviewer signal, approval behavior, billing interpretation, or production recovery guarantees.

## Product-owner decision

The current decision is recorded in [M02.1 acceptance](M02_1_ACCEPTANCE.md). The private lab and its unmerged MR were left available for inspection; M03 does not authorize further GitLab operations.
