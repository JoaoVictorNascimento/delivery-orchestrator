# Worktree Conventions

Use a stable task ID such as `H00-09`. Name a task branch `h00/<id>-<short-topic>` and give each task a separate worktree outside the source checkout. Before creating one, inspect `git status` and `git worktree list`; leave existing user changes in their current worktree. Do not branch from uncommitted user changes by assumption.

Record allowed paths and one owner for shared files in the Task Brief. The Integrator owns shared contracts, root configuration and integration ordering. Git worktrees share the common Git directory, refs and object store: avoid concurrent changes to one branch/ref and serialize integration. Do not delete Git lock files or clean another task's worktree.

Put task artifacts in `.harness/tasks/<id>/` (ignored by Git), with synthetic fixtures only. A later product runtime must give each worktree distinct data files and bound-checked ports; no product database or server exists now. Worktree separation does not isolate user credentials. Cleanup requires checking the exact task-owned path and preserving all unowned files.

Native Codex subagent creation does not provision a separate worktree. The coordinator must create or select each write task's worktree, pass its absolute path and base commit to the Builder, and verify the Builder's actual changed files there. A read-only Verifier can review those paths independently. Never assume the agent's display name establishes file ownership.
