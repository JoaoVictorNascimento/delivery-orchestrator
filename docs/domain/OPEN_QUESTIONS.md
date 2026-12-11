# Open Product and Architecture Questions

This file contains only questions that remain unresolved after the approved decisions in [PRODUCT_OWNER_DECISIONS.md](PRODUCT_OWNER_DECISIONS.md). No unanswered issue is implied to be resolved by M03 acceptance.

## Confirmed interpretation retained from M03

| ID | Confirmed interpretation | Boundary |
|---|---|---|
| Q05 | Every newly published revision establishes a new revision-bound evidence scope while retaining its relationship to the logical correction cycle. | This is a domain interpretation, not a provider revision-association algorithm. |

## Questions assigned to future milestones

| ID | Remaining question | Current safe modeling rule | Owner / milestone |
|---|---|---|---|
| Q04 | Who may use reviewer completion fallback, and what authorization establishes reviewer identity? | Require authorized human confirmation bound to exact revision; it cannot bypass CI, approvals or discussion resolution. | Product owner / M04 policy, M07 validation |
| Q07 | Which finding categories are eligible for explicit acceptance as exceptions? | Exception is auditable and scoped; it never waives mandatory constraints, required quality gates/approvals, or discussion resolution. No category is declared eligible in M03. | Product owner / M04 policy |
| Q09 | What process ownership/containment applies when agents launch background writers or the supervisor exits? | Keep write lease and delivery blocked until writer/process state is reconciled. Prompt-only instructions are insufficient. | Security/architecture / M04, M05; verify in M07 |
| Q10 | What proves an abandoned write lease can safely be released after restart? | Unknown holder remains blocked until process and workspace/ref state is reconciled. | M04/M05 |
| Q11 | What exact content and parent binding authorizes granular commit sequences? | Bind approved content/path scope, base/parents, each authorized intermediate commit and final tree; final implementation is deferred. | M04/M05 |
| Q12 | Which pipeline types (source branch, merged-results, merge train) satisfy configured CI policy? | Preserve pipeline type plus source/target/result revisions; accept only when applicability is positively established. | Product owner / M04, M07 |
| Q14 | How are duplicate findings matched across reviewers and revisions? | Preserve source identities and evidence; do not merge histories without an explicit match decision. | M04/M05 |
| Q15 | What retention/deletion guarantees apply to source references, logs and reports? | Keep safe summaries/references by default; no hidden reasoning. | Product owner / M04 |
| Q16 | What provider semantics define cache inclusion, cumulative counters, billable usage and cost? | Preserve raw observations; normalized values remain unknown without verified semantics. | M04/M05/M07 |
| Q17 | How do capability observations expire or become stale? | Record observed-at, source/version, host/project/operation and permission basis; do not assume a universal TTL. | M04 |
| Q18 | What identity model authenticates human decisions for single-user and multi-user use? | Record actor identity and authorization result; identity/session mechanics are deferred. | M04 |
| Q21 | Can one project map to multiple workspaces/worktrees concurrently? | Model Workspace separately; keep one managed writer per Git common directory as the conservative hypothesis. | Architecture / M04, M07 |
| Q22 | Which Cursor/Codex capabilities are common across versions? | Preserve capability checks and manual fallback; do not promise parity from current samples. | M04/M05/M07 |
| Q23 | Are the four Delivery Skill files portable across native skill ecosystems? | Treat them as advisory references until native installation/invocation and portability are demonstrated. | M05/M07 |
| Q24 | Which project-level gates are mandatory and not overridable by maintainers? | Product-wide mandatory constraints remain non-overridable; project configuration may add gates but cannot weaken them. | Product owner / M04 |

Decisions Q01, Q02, Q03, Q08, Q13, Q19 and Q20, plus consolidations Q06 and Q25, are recorded in the decision record rather than repeated as open questions.
