# M02.1 Round 3 Delta Execution Plan

**Prepared:** 2026-11-26. **Scope:** Real integration against only `gitlab.com` and one newly created private personal laboratory. Do not change production modules, approved prototypes, brand assets, license, or the product repository's Git history/remotes.

## Prior evidence retained (not repeated)

Round 2 provides real local Cursor/Codex CLI execution, cancellation/resume, structured telemetry, usage samples, workspace ownership, approved commit-tree verification to a disposable local bare repository, checkpoint recovery against a fake remote, local REST/SSE/MCP fixtures, credential handling with dummy data, generic skill checks, and a synthetic end-to-end scenario. These results remain classified as recorded in [Round 2 summary](ROUND_2_SUMMARY.md) and individual reports. They do **not** prove GitLab project reads/writes, MR lifecycle, GitLab CI, review/discussion behavior, or real remote recovery.

Do not rerun provider probes or the full local suite unless an integration failure requires it. Reuse `round2/common.py`, `approval_integrity.py`, `ownership.py`, `checkpoint_recovery.py`, `reviewer_fallback.py`, `pipeline_classifier.py`, `review_skill.py`, `delivery_skills.py`, and `e2e_scenario.py` as reference experiments. Inspect their safety assumptions before adapting them. Never reuse `gitlab_env.py` as-is: it uses current/default host context and is unsafe for Round 3's host-isolation boundary.

## Host and target allowlist gate

Every GitLab API/CLI call must specify `--hostname gitlab.com`. Do not inspect default/all-host status, call the corporate host, invoke the GitLab MCP connector, or use the product repository's remotes. Discover the authenticated username with a read-only `gitlab.com` user request. Check for `username/delivery-orchestrator-playground` before creating it. If it exists, validate owner namespace, visibility, name, and laboratory description; stop and request input if identity is uncertain. If created, retain exact project ID/path/URLs only in a local ignored lab manifest; public reports use a redacted namespace and reference the manifest by evidence ID.

Before each mutation, compare project ID, project path, and host with the manifest. For Git push, verify all effective push URLs, `insteadOf` rewrites, environment overrides and SSH target; permit only the exact laboratory path on `gitlab.com`. Never embed credentials in a URL or subprocess argument. Use the existing `glab` login. Never pass the broad PAT to CI. Do not create another credential without authorization.

## Workstreams, dependencies, and status

```text
R3-00 Read-only host/account check
  └─ POC-16 private personal lab provision + allowlist + isolated clone
       ├─ local synthetic application, rules, branches and baseline CI
       ├─ POC-17 push/tree integrity ─ POC-18 MR lifecycle ─ POC-19 approvals
       ├─ POC-20 comments/discussions ─ POC-21 reviewer ─ POC-22 completion
       ├─ POC-23 pipeline ─ POC-24 failure matrix ─ POC-25 diagnosis
       └─ POC-26 remote reconciliation ─ POC-27 workflow recovery
       └─ POC-28 Delivery Skill files (local/remote use is serialized with their target MR)
            └─ POC-29 integrated lifecycle, only after independent gates work
```

| ID | Work | Initial status / gate |
|---|---|---|
| R3-00 | Explicit-host auth and personal identity discovery | Not run yet; read-only only |
| POC-16 | Check name collision; create private personal project; record local allowlist; isolated clone | Not run; create only after account/namespace verified |
| Baseline | Synthetic TypeScript order calculator, pinned dependencies, rules, branches and CI | Not run; local install/build first; no paid services |
| POC-17 | Remote branches, exact-tree approved commit push, non-fast-forward rejection | Not run; lab only; normal push only |
| POC-18 | MR creation/read/update/dedup, SHA and diff versions | Not run; lab only |
| POC-19 | Tier-aware approvals/readiness and distinction from functional approval | Not run; unsupported tier features stay blocked |
| POC-20 | Notes, inline diff discussions, resolution/reopen, stale revision | Not run; lab only; comments synthetic and untrusted |
| POC-21 | Deterministic local reviewer, structured findings and SHA-bound completion | Not run; do not add PAT to CI; use local authenticated CLI if needed |
| POC-22 | Completion detector, old-SHA/duplicate/missing/failure and fallback | Not run; no silence-as-success |
| POC-23 | Real pipeline/job lifecycle and bounded polling | Not run; stop on no runner/quota/payment requirement |
| POC-24 | Small controlled failures, current-SHA association, recovery | Not run; one purposeful pipeline per scenario; no quota purchases |
| POC-25 | Diagnosis without weakening quality checks | Not run; correction only in disposable laboratory |
| POC-26 | Operation ledger and safe reconciliation for selected real effects | Not run; no blind retries |
| POC-27 | Restart/reconcile after selected stages | Not run; serialize writers and protect MR state |
| POC-28 | Locate and inspect four Delivery Skill files; evaluate native invocation without modifying them | Not run at launch; stand-ins do not count |
| POC-29 | End-to-end delivery across the actual lab | Not run; only after prior operations and safety gates validate |

## Resource strategy

Use Node, pnpm and Git already installed. Install only pinned app dependencies needed for TypeScript, Vitest, ESLint and Prettier. Check runner availability and quota before triggering CI. Use bounded polling, small jobs and one controlled pipeline per meaningful failure. If runner identity verification, paid GitLab tier, purchase or upgrade is required, stop that branch of work and continue local/API/MR experiments that do not depend on it.

## Evidence and reporting

Create `experiments/technical-feasibility/round3/` for isolated utilities, fixtures and sanitized evidence only. Keep the actual app in a separate directory outside this repository. Public docs must not contain personal account identifiers, private MR text, credential data, or exact private Git URLs. Keep the exact allowlist in an ignored local manifest. Preserve prior classifications and map Round 2 IDs explicitly.

Write reports for POC-16 through POC-29 with actual/synthetic distinction, tool version, permissions, sanitized procedure, result, limits, reconciliation, and classification. Update the GitLab capability matrix, risk assessment, data matrix, feasibility report, skills validation, end-to-end scenario, and M03 readiness independently of any project-owner decision.

## Stop and continue rules

- Wrong/unverified personal account or unexpected project collision: stop all remote mutation and ask the product owner.
- Authentication failure: do not change login/config; continue local lab app work only after project provisioning is available.
- GitLab runner unavailable, tier limit, or paid requirement: stop CI-dependent probes without purchase; continue API, Git and review probes.
- Any effective Git destination not exactly the allowlisted personal project: stop push.
- Never merge, force-push, delete the project, modify existing repositories, or create commits/pushes in Delivery Orchestrator.
- Round 3 may recommend `ACCEPTED`, `ACCEPTED_WITH_DEFERRED_RISKS`, or `NOT_READY`, but cannot accept M02.1 or start M03 without a separate product-owner decision.

## Execution status update

The launch statuses in the execution tables are historical snapshots, not current results.

The launch statuses in the table above are historical. Execution on 2026-11-26 verified explicit-host personal GitLab.com access, created the private lab, cloned it outside the product repository, and published an isolated synthetic app with guarded commit/tree pushes. POC-16 is `PASS`. POC-17 through POC-23 have bounded real-lab evidence and remain `PARTIAL` as classified in their individual reports. POC-24's two controlled unit-test failures were corrected; both new revisions passed all five MR pipeline jobs. POC-25 diagnosis was exercised for two cases. POC-26 reconciled a deliberately discarded GitLab comment acknowledgement without duplication; this was not a network fault. POC-27 re-read selected remote effects after restart. POC-28 found and read four skill files in Downloads but did not demonstrate native installation or invocation. POC-29 remains `PARTIAL`. See [Round 3 summary](ROUND_3_SUMMARY.md) for current classifications.

The actual app is in the sibling directory `delivery-orchestrator-playground-r3`; its exact private GitLab identity remains only in the mode-0600 local manifest/access note. The product repository has not been committed or pushed.
