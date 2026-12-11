# ADR-011: Git CLI with Tree Identity and Plumbing Commits

- Status: **Proposed**; accepted by merging slice S4
- Date: 2026-12-11

## Context

`commit(authorized)` must commit exactly the authorized content on the authorized base and branch, or change nothing, in a repository whose hooks and configuration are not trusted ([threat model](../../security/S4_THREAT_MODEL.md)).

## Decision

- Use the installed Git CLI; no library dependency.
- Content identity is the Git tree ID of the working copy (tracked changes plus untracked, not ignored files).
- Commit with `commit-tree` and move the branch with a compare-and-swap `update-ref`, not `git commit`.
- One writer per Git common directory, held with an exclusive SQLite lock, as in ADR-009.
- Refuse repository features that cannot be handled safely instead of approximating them.
- Bind a repository identity into snapshots and approvals.

## Alternatives

- `git commit`: runs hooks and commits whatever the index holds at that instant.
- `libgit2` or `isomorphic-git`: a dependency whose behavior differs from the developer's Git.
- A content hash of our own: could not be compared with the resulting commit.

## Consequences

- The committed tree is the approved one even if files change during the commit.
- Repository hooks do not run. Teams that rely on them must configure them as required checks.
- Submodules, LFS, sparse checkout and partial staging are not supported yet.
- Stored content IDs are Git tree IDs; changing this later invalidates pending approvals.
