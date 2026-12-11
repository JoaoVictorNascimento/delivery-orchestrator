# POC-11 — Snapshot-Bound Approval

- **Objective / hypothesis:** A persisted approval can be bound to a deterministic local snapshot and becomes invalid after relevant repository mutation.
- **Environment / preconditions:** macOS arm64, Git 2.51.0, Python standard library; temporary synthetic repository.
- **Procedure / sanitized command:** `python3 experiments/technical-feasibility/git/poc11_snapshot_approval.py`; calculate SHA-256 over HEAD, index metadata, binary-safe staged and unstaged diffs, and untracked paths/content; persist approval outside the repository; mutate a tracked file and compare snapshots.
- **Observed result:** Exit code 0. A synthetic approval record persisted outside the repository matched the same snapshot; post-approval content mutation changed the fingerprint and publication authorization was rejected. Fixture included staged binary content, unstaged edit, untracked file and deletion. No human approval UI, identity or actual publication was exercised.
- **Evidence:** Reproducible script and successful output. No publication occurred.
- **Limitations / failures:** Hash design is preliminary. Filesystem race between validation and publication is not closed; symlink/path policy, submodules, concurrent processes and atomic remote publication are not proven. Commit-SHA traceability through an actual publication was not tested.
- **Alternatives:** Recompute under checkout lock immediately before commit; bind approved tree to the exact resulting commit tree SHA; use server-side compare-and-swap or another conditional write if supported.
- **Security / privacy:** Only disposable local data; approval metadata kept outside the hashed worktree to avoid self-reference.
- **Architecture impact:** Human Approval Gateway must reference project, delivery/cycle, action type and canonical snapshot; mismatch invalidates approval and blocks publication.
- **Reproduction:** `python3 experiments/technical-feasibility/git/poc11_snapshot_approval.py`.
- **Classification:** **PARTIAL** — snapshot persistence and invalidation validated locally; race-free publication binding remains unproven.
