# M02.1 Technical Feasibility Acceptance

**Decision:** `ACCEPTED_WITH_DEFERRED_RISKS`  
**Decision authority:** Product owner, as explicitly stated in the M03 authorization request  
**Recorded:** 2026-11-26  
**Scope:** M02.1 feasibility work across Rounds 1–3; this is not production acceptance.

## Decision

The product owner accepts M02.1 with deferred risks and authorizes M03 Domain Modeling. The evidence is sufficient to model the product's business language, workflow, safety invariants, evidence requirements, and recovery needs. It is not sufficient to finalize system architecture or claim production integration readiness.

## What this acceptance means

| Question | Decision | Boundary |
|---|---|---|
| Ready for domain modeling? | Yes | M03 may formalize domain concepts and policies from approved requirements and bounded experiments. |
| Sufficient evidence for system design? | Partial | M04 may evaluate choices against the evidence, but must retain capability checks and unresolved integration decisions. This acceptance does not approve an architecture. |
| Validated for production integration? | No | Evidence came from local synthetic experiments, installed CLI behavior, and a private personal GitLab.com laboratory. Corporate GitLab, production credentials, and production deployment were not accessed. |

## Validated capabilities and useful evidence

- Local synthetic experiments exercised workflow state, checkpoint recovery, knowledge isolation, Git ownership, snapshot-bound approval, and immutable commit/tree verification. Their individual classifications and limits remain in the POC reports.
- Cursor and Codex experiments established selected CLI execution, session, and telemetry behavior for the specific installed versions. Documented or synthetic behavior is not represented as verified provider behavior.
- Round 3 used a private personal GitLab.com test project and isolated clones. It exercised guarded normal pushes, exact remote SHA read-back, a deliberately induced non-fast-forward rejection, merge request and discussion operations, pipelines, SHA-bound reviewer status, and reconciliation after a GitLab comment was written while its acknowledgement was deliberately discarded.
- Two controlled unit-test failures were detected by CI; both corrected revisions subsequently passed all five MR pipeline jobs. The deterministic local reviewer detected the missing quantity guard but missed a separate arithmetic defect, which unit tests caught.
- The private MR remained open and unmerged. GitLab reported zero required approvals and no approval rule or approver; an `approved=true` response was not evidence of a human approval. No human functional approval was claimed.

The experiments support modeling exact-revision evidence, explicit authorization, local/remote state reconciliation, guarded writes, and unknown outcomes. They do not prove general correctness, security isolation, provider portability, or service-level behavior.

## Deferred risks and accountable milestones

| Deferred risk | Current evidence and uncertainty | Owning milestone |
|---|---|---|
| Wrong-repository mutation and unmanaged agent shell access | Round 3 exposed an accidental temporary commit in this product repository after an incorrect working directory. The reported soft reset and file removal are reflected in the current worktree and reflog; no independent forensic verification is claimed. Prompt-only instructions are insufficient. | M03 models authorized repository context; M04 defines process/security controls; M05 implements guarded execution and validates repository identity. |
| Production Git/GitLab behavior | A limited personal GitLab.com project was used; corporate GitLab and other GitLab configurations are untested. | M04 integration/security design; M05 adapters; M07 controlled integration and recovery validation. |
| Human approval and review policies | GitLab approval requirements were zero in the lab. Functional approval was not exercised as a real human decision. | M03 defines semantics; M04/M05 design and implement; M07 validates policy and stale-decision behavior. |
| Full external-operation recovery | One deliberately lost comment acknowledgement was reconciled. This simulated discarded acknowledgement, not a real network partition. Unknown push, MR, discussion, status, and retry outcomes are not comprehensively validated. | M03 models lifecycle; M05 implements reconciliation; M07 exercises failure matrix. |
| Reviewer and quality coverage | A deterministic reviewer caught one synthetic case and missed an arithmetic defect. Several failure types and merge-result pipeline cases remain untested. | M03 models evidence applicability; M05 integrates; M07 validates stale and failure cases. |
| Agent process lifecycle and safety | Prompt-only safeguards do not constrain unmanaged subprocesses. Provider session behavior and full child-process termination guarantees are not established. | M04 threat model; M05 ownership/process control; M07 adversarial verification. |
| Delivery Skills compatibility | Four skill files were found and inspected in Downloads. The reports do not demonstrate that they were installed in native skill locations or invoked natively by Cursor/Codex; portability remains unknown. | M04 integration design; M05 capability detection and invocation; M07 cross-provider validation. |
| Telemetry semantics and cost | Some raw provider counters were observed. Cache inclusion, cumulative/incremental meanings, cross-turn aggregation, and billable cost remain provider-specific or unknown. | M03 preserves raw observations; M04 defines verified normalization boundaries; M05/M07 validate provider semantics. |
| Capability and permission variance | Successful authentication does not establish every operation or scope; Git CLI, API, MCP, and SSH capabilities may differ. | M04 capability/security design; M05 detection; M07 permission matrix. |

## Scope incident record

Round 3 reports an auxiliary test commit made in the Delivery Orchestrator repository because the command ran from the wrong working directory. The report says it was immediately soft-reset to the prior HEAD and the test file was removed; it also says the existing working changes remained and no push occurred. The current repository state shows the previously recorded HEAD and preserved user changes, and the reflog retains the temporary commit/reset entry. This is corroboration of repository state, not independent verification of every recovery action. No history cleanup is performed.

The incident establishes a requirement for deterministic validation of project identity, canonical repository root, Git common directory, branch, HEAD, operation, and authorized target. Future controls must also prevent agents from bypassing managed Git guards through unmanaged shell commands. A domain rule alone cannot provide process isolation.

## Classification and evidence handling

Individual experiment labels use only `PASS`, `PARTIAL`, `FAIL`, `BLOCKED`, or `NOT_TESTED`. A `PASS` is scoped to the named experiment and does not mean production readiness. Combined or unexecuted cases remain `PARTIAL`, `BLOCKED`, or `NOT_TESTED` as recorded in each report. Round 3's non-fast-forward rejection was exercised and passed for the controlled stale-clone normal push; granular staging and complete ahead/behind reporting remain untested.

## Authorization and next milestone

The product owner explicitly authorized M03 Domain Modeling. M03 is limited to implementation-independent documentation and domain validation. It does not authorize new GitLab activity, corporate access, production modules, database schemas, API/MCP contracts, infrastructure decisions, commits, or pushes. M03 acceptance remains a proposal for the product owner. M04 does not begin automatically.

## Evidence index

- [Technical feasibility overview](TECHNICAL_FEASIBILITY.md)
- [Detailed feasibility report](TECHNICAL_FEASIBILITY_REPORT.md)
- [Round 2 summary](ROUND_2_SUMMARY.md)
- [Round 3 summary](ROUND_3_SUMMARY.md)
- [Round 3 execution plan](ROUND_3_EXECUTION_PLAN.md)
- [Remaining risks](REMAINING_RISKS.md)
- [Data availability matrix](DATA_AVAILABILITY_MATRIX.md)
- [POC-17 remote Git](poc-results/POC-17-remote-git.md)
- [POC-24 controlled failures](poc-results/POC-24-controlled-failures.md)
- [POC-26 remote effect reconciliation](poc-results/POC-26-remote-effect-reconciliation.md)
- [POC-28 Delivery Skills](poc-results/POC-28-installed-delivery-skills.md)
- [POC-29 integrated lifecycle](poc-results/POC-29-integrated-lifecycle.md)
