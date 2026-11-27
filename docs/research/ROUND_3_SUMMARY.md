# M02.1 Round 3 Summary — GitLab.com Integration

**Date:** 2026-11-26. **Scope:** One private personal GitLab.com laboratory only. **Product repo:** No resulting commit or push; existing remotes were not changed. **Production modules/prototypes:** Not changed by this round.

## Result

Round 3 advances GitLab feasibility from Round 2's blocked project access to real, scoped GitLab.com integration evidence. It does not validate the corporate GitLab host or corporate reviewer. The project remains private and the MR remains open and unmerged. The product owner subsequently accepted M02.1 as `ACCEPTED_WITH_DEFERRED_RISKS` and authorized M03; see [the formal acceptance](M02_1_ACCEPTANCE.md). This summary preserves the experiment-time facts.

## Operations and evidence

- Created the requested private personal project after explicit-host identity and name checks; kept its exact ID, path, URLs, owner, branch allowlist and remote guard in a mode-0600 manifest outside the product repository.
- Built a synthetic TypeScript order-calculator app in a separate directory. Pinned dependencies. Local formatting, lint, typecheck, eight unit tests, and deterministic review passed after correction. `esbuild` is the only dependency permitted to run its install build.
- Pushed only approved full-SHA/tree commits to the lab through a guard that disables global/system Git config, validates the exact project, rejects URL rewrites/pushurls, uses the authenticated `glab` credential helper and verifies remote refs after normal push.
- Observed the baseline push pipeline pass all four jobs. Created one real MR and observed an MR pipeline; discovered and fixed the reviewer job's undeclared dependence on the Git binary in a minimal Alpine image.
- Published synthetic general and inline discussion notes, a reply, resolution/reopen, deterministic reviewer completion note and a current-SHA commit status. An older signal remains stale and is not treated as current.
- Deliberately discarded the client acknowledgement after a real note write. A new process reconciled the unique marker and a second reconciliation found the same single effect without a duplicate. This simulated a lost acknowledgement; it was not a network fault.
- Injected a controlled subtotal defect. The real MR pipeline failed in unit tests (4/8 failed); the trace matched the local expected-value mismatch. Restored the implementation and pushed a correction. The new MR pipeline passed all five jobs on the new head SHA; the earlier green pipeline was not reused for the defective/newer revision.
- Removed the positive-quantity guard in a separate controlled commit. Two unit tests failed in the real MR pipeline, and the local reviewer published one structured `SYN-ORDER-001` finding note plus a failed commit status tied to that SHA. Restored the guard; the latest five-job pipeline passed on the new head SHA.
- Published a fresh reviewer completion note and successful commit status for the corrected SHA. Rechecked that MR head, pipeline SHA, review note and status match. Resolved the synthetic inline discussion after confirming the assertion remained in the final revision and its pipeline passed.
- Queried project approvals, approval rules, branch protection, namespace plan/quota, shared runner availability, pipeline/job states, and one failed job trace. No paid compute or tier upgrade was required.
- Observed 15 shared-runner minutes used for the month and zero purchased minutes.
- **Scope incident:** One auxiliary non-fast-forward test commit was accidentally created in the product repository due to a wrong working directory. It was immediately soft-reset to the prior HEAD, and the new test file was removed. The existing working changes remained present; no product-repository push occurred. The reflog retains the temporary commit/reset record. The mistake and recovery are documented in POC-17.

## POC classifications

| POC | Classification | Result |
|---|---|---|
| 16 — Provisioning | PASS | Private personal project and isolated app clone verified. |
| 17 — Remote Git | PARTIAL | Guarded normal push, SHA/tree verification, and non-fast-forward rejection passed; granular staging and full ahead/behind reporting remain untested. |
| 18 — MR lifecycle | PARTIAL | One real MR/read/diff/pipeline; update and full pagination remain untested. |
| 19 — Approvals/readiness | PARTIAL | API readable; zero required approvals and no rules/approvers, so no human approval evidence. |
| 20 — Comments/discussions | PARTIAL | Note, diff position, reply, resolve/reopen observed. GitLab refreshed the position SHA for an unchanged line; deleted/moved-line behavior remains untested. |
| 21 — Deterministic reviewer | PARTIAL | Structured finding, completion note, and commit status published against exact SHAs; not an AI or corporate reviewer. Missed the arithmetic defect. |
| 22 — Completion detector | PARTIAL | Current SHA, duplicate marker and stale-SHA checks exercised; remaining states incomplete. |
| 23 — Pipeline lifecycle | PARTIAL | Baseline/MR pipelines, jobs, durations, trace and SHA association observed; retry/cancel variants not run. |
| 24 — Failure matrix | PARTIAL | Two controlled unit failures were corrected; each new revision passed all five MR pipeline jobs. Other scenarios not run. |
| 25 — Diagnosis | PARTIAL | Alpine reviewer failure and controlled test failure diagnosed; corrections passed without weakening gates. |
| 26 — Remote reconciliation | PARTIAL | One real lost-ack note reconciled without duplicate; broader cases remain open. |
| 27 — Workflow recovery | PARTIAL | Selected remote effects and stale evidence re-read after process restart; no complete persisted workflow engine. |
| 28 — Delivery Skills discovery | PARTIAL | Four skills located/read; native provider invocation and portability not tested. |
| 29 — Integrated lifecycle | PARTIAL | Current CI/reviewer evidence and discussion resolution are SHA-bound. The reviewer missed the arithmetic defect; other scenarios, approvals and learning activation remain incomplete. |

## Limits and recommendations

- Personal GitLab.com behavior does not generalize to corporate GitLab permissions, fields, approvals, or review automation.
- GitLab Free lab configuration has no required approval rules; `approved=true` with zero required approvals is not a human approval.
- The deterministic reviewer is deliberately narrow and its successful status is not proof of general correctness.
- Retry, cancellation, merge-result pipelines, remaining controlled failures, complete workflow restart, and several review completion fallback states remain untested.
- Do not generalize lab evidence to production or corporate behavior. M02.1 acceptance and M03 authorization are now recorded separately in [the acceptance record](M02_1_ACCEPTANCE.md); M03 acceptance remains pending.

## Private references

Exact project/MR URLs and identities are in the private access note outside this repository and the mode-0600 local manifest. Public research files contain no personal project identifiers or private MR text.
