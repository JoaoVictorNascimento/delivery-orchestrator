# ADR-009: Delivery Records in SQLite with Reconciling Steps

- Status: **Proposed** in slice S2; merging the slice accepts it
- Date: 2026-12-11

## Context

Deliveries must survive restarts and lost responses without repeating commits, pushes, merge requests or corrections (FR-18, NFR-02, NFR-03). A remote effect and a local write cannot be atomic together.

## Decision

- Store each delivery as one JSON record, with its events, in a SQLite table, using the built-in `node:sqlite` module. A single-row write is the transaction; a version column rejects stale writers.
- One coordinator process per data directory (ADR-004), enforced by an exclusive SQLite lock that the operating system releases if the process dies.
- Save the next step before performing it. Every step first observes what already happened (HEAD, remote branch, open merge request, working copy), so normal execution and recovery are the same code.
- Never recover on load. `reconcile` is an explicit command; a cause that persists blocks the delivery again.

## Alternatives

- `better-sqlite3`: stable API, but a native dependency that must be compiled or downloaded.
- JSON files: no dependency, but locking and atomic replacement would be ours to maintain.
- Event sourcing or a workflow engine: more than the current workflow needs.

## Consequences

- No new dependency. Requires Node 22.13 or later, where `node:sqlite` is still marked experimental; it stays behind the `DeliveryStore` port.
- The record has a schema version and unknown versions are refused. There is no migration yet.
- Queries across deliveries and an event cursor for the dashboard (S3) will need columns or tables.
- Before real adapters: `commit` should take the authorized content and base and fail without effect on a mismatch (S4), and agent runs need an identity so that a run still in flight can be found (S6). Today both are only checked afterwards.
- Orphaned agent child processes that keep writing are not covered; this belongs to the S6 safety work.
- Retention, backup and deletion remain open (M04.6).
