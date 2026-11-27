# POC-10 — Granular Git Operations

- **Objective / hypothesis:** Logical Git changes can be partially staged, committed, and kept separate from unrelated working changes.
- **Environment / preconditions:** macOS arm64, Git 2.51.0, Python standard library; fresh temporary local Git repository with synthetic content.
- **Procedure / sanitized command:** `python3 experiments/technical-feasibility/git/poc10_granular_git.py`; script staged one hunk with `git apply --cached`, committed it, and inspected the remaining diff/status.
- **Observed result:** Exit code 0. The first hunk was committed while the second hunk and unrelated untracked file remained unchanged and visible.
- **Evidence:** Reproducible script and successful terminal output.
- **Limitations / failures:** This fixture does not test binary partial staging, concurrent modifications, interruption recovery, complex rename/conflict behavior or orchestration policy.
- **Alternatives:** Use Git plumbing/patch operations behind a narrow adapter; require expected snapshot checks before and after each mutation.
- **Security / privacy:** Temporary repository only; no real checkout or remote touched. No force push, reset, cleanup or merge operation.
- **Architecture impact:** Git Engine must inspect staged/unstaged changes separately and preserve unrelated changes; agent analysis does not justify building an IDE/diff viewer.
- **Reproduction:** `python3 experiments/technical-feasibility/git/poc10_granular_git.py`.
- **Classification:** **PARTIAL** — core partial-stage/commit preservation validated; interruption and broader cases remain open.
