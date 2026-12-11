# POC-25 — Pipeline Diagnosis

- **Objective:** Diagnose a real laboratory CI failure without weakening quality gates.
- **Observed:** The current MR's deterministic-review job failed with `spawnSync git ENOENT` in `node:22.17.1-alpine`; dependency installation, lint, typecheck, and tests passed. The cause was an undeclared runtime dependency on a Git binary in the CI image. The correction replaces `git ls-files src` with recursive Node filesystem enumeration and uses the GitLab-provided `CI_COMMIT_SHA`; local unbound runs are explicitly labeled. No tests or lint rules were disabled and no dependency or timeout was added.
- **Classification:** **PARTIAL**. The two diagnosed cases passed; the full failure matrix remains incomplete. Local format, lint, typecheck, eight unit tests, and reviewer checks passed after correction. Both corrected commits were pushed normally; the latest five-job MR pipeline passed on the current head SHA.
- **Human intervention:** If the corrected pipeline still fails because of runner/infrastructure behavior, stop rather than applying speculative CI changes.
