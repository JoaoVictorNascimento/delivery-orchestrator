# POC-10B — Workspace Ownership and Lifecycle Guards

- **Objective:** Test an experimental state machine and exclusive write ownership for one workspace, including shared Git worktrees.
- **Acceptance criteria:** Allow writes during correction; reject commit while modification, validation, or approval is incomplete; reject stale publication; allow one writer per shared Git directory; allow another repository; release ownership only after the process and child writers exit; reconcile an abandoned lock; do not release ownership on `turn.completed` alone.
- **Environment:** Disposable repositories and `fcntl` locks. Git 2.51.0. Not a production state model.
- **Tool versions:** Python 3.13.5.
- **Reproduction:** `experiments/technical-feasibility/round2/workflow_machine.py` and `ownership.py` through the local suite.
- **Sanitized evidence:** Commit was rejected before validation, during correction, and before approval. A turn-completed note left the writer count unchanged. Release failed while a child `sleep` was alive and succeeded after it was killed. A second process using a linked worktree could not acquire the same Git common directory. A second repository could. After the holder was killed, the next acquire reported reconciliation. Two worktrees saw the same branch ref after a commit in one of them.
- **Observed results:** Ownership follows the Git common directory, not the working directory. Worktrees are not independent writers. Process exit and child-process exit are separate from provider turn completion.
- **Limitations:** The lock is local to one machine and one lock directory. It does not control an editor that ignores it. The state list is experimental.
- **Security considerations:** Locks lived in the temporary directory and were removed with it. No user repository was locked.
- **Remaining risks:** A crashed orchestrator must reconcile the lock before another delivery writes the same repository. Ref updates in one worktree are visible to the other.
- **Architectural implications:** Key workspace ownership by Git common directory. Release it only after managed writer processes have exited. Keep the state machine as the commit and publish guard.
- **Classification:** **PASS** for the experimental guards. This does not accept a production state model.
