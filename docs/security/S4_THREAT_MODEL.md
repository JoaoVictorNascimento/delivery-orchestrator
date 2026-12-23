# S4 Threat Model: Real Local Git

Safety gate of the [acceleration plan](../ACCELERATION_PLAN.md) for the Git CLI adapter (`src/adapters/git/`). Design choice: [ADR-011](../architecture/adr/ADR-011-git-cli-adapter.md). Network remotes: see the [S5 model](S5_THREAT_MODEL.md).

## Assets and adversaries

Assets: the developer's history, working copy, index and credentials.

Adversaries: honest mistakes (wrong directory, stale approval, a second delivery), and repository content that is not trusted (hooks, local config, attributes, nested repositories, environment inherited from a shell or editor). A hostile process running as the same user while the adapter works is **not** contained: it can already do anything the adapter can.

## Repository identity

The configuration names the canonical root and the Git common directory. Every operation verifies, before doing anything else:

- the root is already canonical (no symlink in it) and is the top level that Git discovers from it, so a subdirectory or a nested repository is refused;
- the common directory Git discovers is the configured one;
- in a main working copy, `.git` is its own directory, so a `.git` file borrowing another repository is refused (this also refuses `--separate-git-dir` and submodule checkouts);
- for a linked worktree, its Git directory is registered under `<common>/worktrees` and points back to this root;
- the branch is not checked out in any other working copy (a stale entry counts until `git worktree prune`). A branch being rebased or bisected elsewhere is not detected; reaching that state needs a forced checkout, and Git then refuses to overwrite the ref;
- HEAD is a branch with a commit (not detached or unborn; a symbolic branch is followed, as Git does) and no merge, rebase, cherry-pick, revert or bisect is in progress.

`repositoryId` (hash of root and common directory) is part of every snapshot, is stored with the delivery and is bound into approvals, so resuming a delivery against another checkout blocks it. Branch and HEAD are bound in the snapshot and re-verified at commit time.

All later commands pass `--git-dir` and `--work-tree` explicitly.

## Write paths

| Write | When | Control |
|---|---|---|
| Loose objects | `commit` only | `inspect` and `runChecks` hash into a temporary object directory |
| Branch ref and reflog | `commit` | `update-ref <new> <base>` compare-and-swap, `--no-deref` |
| Index | `commit` | Under Git's own `index.lock`; refused if the index holds content that is neither in HEAD nor in the authorized tree |
| `index.lock`, journal, temporary index | `commit` and its recovery | Only files this adapter created, identified by a journal with their hash |
| Writer lock file in the common directory | `runChecks`, `commit`, recovery | One writer per common directory; the OS releases it if the process dies |
| Working copy | Never by the adapter; configured checks may | Content is compared before and after the checks |

There is no force, merge, reset, checkout, branch deletion or push. The commit is built from the authorized tree object (`commit-tree`), so edits made while committing cannot enter it.

## Code execution from the repository

| Vector | Control |
|---|---|
| Hooks (including `reference-transaction`, `post-index-change`) | `core.hooksPath=/dev/null`; `hook.*` config refused; plumbing commands only |
| `core.fsmonitor` | Forced off |
| Clean, smudge and process filters | Refused if configured, or if any path has a `filter` attribute |
| Submodules (their own config would run) and untracked nested repositories | Refused |
| Lazy fetch in partial clones, any transport | Partial clones refused; `protocol.allow=never`, `GIT_NO_LAZY_FETCH` |
| Commit signing, external diff, pager, editor | Not invoked; signing forced off |
| A `git` binary planted in the repository | Resolved once from absolute `PATH` entries outside the root |

System and global config are not read by commands that touch the repository. Only `user.name`, `user.email`, `core.excludesFile` and `core.attributesFile` are read from them, as data; the two files must be regular files. Every Git command has a timeout.

## Environment and credentials

Child processes get an allow-list environment, never a copy of the parent's. `GIT_DIR`, `GIT_WORK_TREE`, `GIT_INDEX_FILE`, `GIT_OBJECT_DIRECTORY`, `GIT_CONFIG_*`, `GIT_SSH_COMMAND`, tokens and agent sockets are therefore dropped. Checks get a throwaway `HOME`; a check receives more variables only if its configuration names them.

Checks run repository code. This is **not a sandbox**: they can read any file the user can read (including CLI logins, by absolute path) and use the network. Configure only checks you would run yourself.

**Since S6.5:** a check's `env` list may no longer name variables that decide what the check runs or reads (`PATH`, `HOME`, `LANG`, `TMPDIR`, `LC_*`, `NODE_*`, `LD_*`, `DYLD_*`, `XDG_*`, `CLAUDE_CONFIG_DIR`, `*PROXY*`, in any letter case). A `src/cli/local.ts` configuration that listed one of them now fails at start; remove it.

The check list is explicit and must be non-empty, and the CLI refuses a configuration file stored in, or reached through, a working copy or the Git directory of the repository (every symlink hop followed, compared by inode, hard links refused), so repository content cannot weaken it.

## Process lifetime

Checks run in their own process group, with a timeout; the group is killed when the command ends, times out or the process exits normally. A descendant that starts a new session escapes. If the orchestrator is killed with `SIGKILL`, running checks are orphaned and the writer lock is released while they may still write; the commit is still safe because it contains only the authorized tree.

A kill during `commit` leaves either nothing (an unreferenced object, possibly our `index.lock`) or the commit with a stale index. The next operation recognizes its own journal and removes its lock or installs the new index. `reconcile` then continues without a second commit.

## Residual risks and limitations

- Other tools do not take the writer lock. `index.lock` stops concurrent Git commands in the same worktree during the commit, not editors or a direct `update-ref` (which the compare-and-swap catches).
- Local config could change between its verification and the command that follows (same-user process only).
- The writer lock covers each operation, not a whole delivery; two deliveries on one checkout can interleave, and the stale one commits nothing.
- Untracked files that are not ignored are part of the content. Review the file list before approving; ignore secrets.
- Unsupported, refused: `--separate-git-dir`, submodule checkouts, added names that differ only in case, submodules, Git LFS and other filters, sparse checkout, `assume-unchanged`/`skip-worktree`, partial clones, partially staged files.
- Global `core.autocrlf` is not applied.
- On a case-insensitive disk, a rename that only changes case is not detected (Git behaves the same).
- A read made while another process is committing may be refused; the delivery blocks and `reconcile` continues it.
- Each inspection rehashes the whole working copy; large repositories are slow.
- A kill leaves temporary directories behind, and a Git command that was blocked may outlive the orchestrator. A journal made unreadable by a power loss is discarded and an `index.lock` may need manual removal.
- Checks see ignored files, so a pass can depend on content that is not committed.
- Commits are not signed.
- macOS and Linux only, Git 2.36 or later.
