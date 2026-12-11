# M02.1 Remaining Risks

**Updated:** 2026-11-26. Classifications follow the milestone where the risk should be resolved. None of these risks is a reason to invent an unobserved capability.

| Risk | Impact | Classification |
|---|---|---|
| Corporate project, MR, discussion, approval, and pipeline fields are unread | External evidence shape is provisional | Deferrable to M04 and M05. Domain concepts can name external evidence without freezing field lists. |
| Reviewer completion signal is unknown | Automation might treat silence as success | Deferrable to M07 and M08 for the real signal. The human fallback can be modeled in M03. |
| Remote write recovery has narrow coverage | A real GitLab comment was created while its acknowledgement was deliberately discarded, then reconciled; this simulated lost acknowledgement is not a network fault and does not cover other operations | Deferrable to M07; reconcile unknown outcomes before retrying. |
| API token scope differs from SSH Git access | A read-only token does not define push safety | Deferrable to M04 security design. Blocking for any real publish design, not for local domain modeling. |
| GitLab MCP credential returned 403 while the CLI read succeeded | Choosing the wrong credential fails closed or surprises the user | Deferrable to M04 and M05. Capability detection must keep them separate. |
| Cache inclusion is undocumented | Usage totals can be wrong | Deferrable to M04 and M06. M03 should store raw counters and nullable normalized fields. |
| Resumed turns can repeat input context | Summing input tokens double-counts | Deferrable to M06. The experiment already refuses the sum. |
| Cursor sandbox flag did not describe a proven isolation boundary | A workspace flag may be mistaken for a security boundary | Deferrable to M04 and M07. |
| `--trust` may persist a directory decision | Non-interactive Cursor runs have a configuration side effect | Deferrable to M04. |
| App Server and SDK were not executed | A later adapter choice lacks runtime evidence | Deferrable to M04. CLI execution is enough for the first hypothesis. |
| Corporate Finding skill was not executed | Project-specific review behavior is unknown | Deferrable to M05 and M08. Generic skill shape can be modeled now. |
| Delivery skills were not executed as installed packages | Agents may not follow the installed procedure | Deferrable to M06 and M08. Skills stay proposals, not policy. |
| Worktree lock is local and advisory | Another tool can still write | Deferrable to M05 and M07. M03 should still state exclusive write ownership. |
| Fingerprint is not a publication proof | The wrong commit can be published | Addressed experimentally by tree verification. Production enforcement belongs to M06 and M07. |
| Knowledge file is not a security boundary | Direct file write bypasses approval | Deferrable to M04 and M06. |
| Credential files remain readable through the home directory | Child processes can still find CLI logins | Deferrable to M04. |
| No cross-platform secret store | macOS Keychain evidence does not cover Linux or Windows | Deferrable to M04 and M09. |

## Not blocking domain modeling

The local workflow concepts needed for a first domain model were exercised: delivery state, correction versus commit, approval bound to content, workspace identity, checkpoint, external effect identity, skill result, project-scoped knowledge, and provider usage as raw observations.

## Still blocking a claim of full feasibility

Calling M02.1 fully closed would hide the unread GitLab project surface, the unknown reviewer signal, and the unproven remote-write recovery. Those items stay visible in the readiness assessment.

## Round 3 update

The personal GitLab.com lab has now verified project reads/writes, protected branch state, normal push, one MR, comments/discussions, pipeline/job reads, a deterministic SHA-bound reviewer signal, and one deliberately discarded-ack comment reconciliation. This simulated lost acknowledgement is not a network fault. These results supersede the earlier Round 2 statement that all GitLab project reads and writes were blocked, but they do **not** resolve corporate-host access or validate the actual corporate reviewer.

| Risk | Impact | Classification |
|---|---|---|
| Corporate GitLab fields, permissions, approvals, and reviewer remain untested | Personal-lab behavior may not match the deployment target | Blocking for claims about the corporate integration; keep explicit per-host capability status. |
| GitLab Free lab has no configured required approval rules or independent approver | Human approval/reset behavior and required discussion gates are unverified | Deferrable to a suitably configured test environment; never infer approval from `approved=true` when zero approvals are required. |
| Failure/recovery coverage remains partial | Two corrected revisions passed all five MR pipeline jobs; unrelated failure modes remain untested | Keep each result tied to its revision; complete broader failure matrix in M07. |
| Retry, cancellation, merged-results, and full failure matrix are incomplete | Pipeline lifecycle coverage is partial | Defer those claims; do not retry or cancel without a scenario-specific purpose. |
| Full workflow state-machine restart and review fallback cases are incomplete | More than the selected note effect is not yet recovery-proven | Keep state unknown and reconcile before any future non-idempotent retry. |
| Native Cursor/Codex invocation of Delivery Skill files was not demonstrated; native installation is unverified | Skill portability and provider behavior remain unknown | Skills remain advisory; keep deterministic guards independent. |
