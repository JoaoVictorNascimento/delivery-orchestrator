# S7.0 Threat Model: Shared Contracts

High-risk because it touches the sandbox's hidden-path list and the persistence schema. It adds no new capability: no new process, network use or write path. Nothing here ran against a real GitLab or a real agent binary; tests use synthetic homes, the synthetic agent executable and temporary SQLite files. The residual risks of [S6](S6_THREAT_MODEL.md) and [S6.5](S65_THREAT_MODEL.md) are unchanged.

## What changed

1. The sandbox hides more login directories (`~/.codex`, `~/.cursor`, `~/.gemini`, `~/.config/opencode`, `~/.config/github-copilot`, `~/.config/glab-cli`, `~/.kube`, `~/.azure`, `~/.pypirc`, `~/.cargo/credentials.toml`, and the Cursor, VS Code and Codex folders under `Library/Application Support`).
2. Agent results carry an execution record; `Finding` gains optional fields; `agent.provider` selects the adapter (only `claude`).
3. SQLite schema v2, with a migration from v1; delivery records of schema 2 (schema 1 is still read).
4. Stub screen routes behind the access token, and locale files.

## Does hiding the new paths break a legitimate agent home?

No, for the supported setup, by construction and by test.

- The agent's own HOME is `agent.home`, a separate directory the composition makes writable. It is not the developer's home, so none of the hidden directories is in it.
- `developerSecrets` no longer exempts a whole listed directory because something the process needs is inside it. It hides every other entry of that directory and leaves only the path to what is needed readable. The agent gets its working copy, its home, its runs directory and the binary's install directory (or only the binary file, when its directory is itself a login directory such as `~/.codex`). Claude's own `~/.claude/local/claude` therefore works while `~/.claude/credentials.json` and the rest of `~/.claude` stay hidden. Symlinks are resolved with `realpathSync.native` first.
- **The checks get no exemption at all**: their hidden list is computed with only the working copy as needed, so a check cannot read the install directory or any login file. `test/agent-sandbox-logins.test.ts` builds the `~/.claude/local` layout with a symlinked binary and shows a check getting `EPERM` on the login file and on the install directory.
- **Residual:** entries created in a partly exposed listed directory after the run starts are not hidden, and the agent can read everything in its install directory, including files it does not need.
- A provider whose login lives somewhere not in the list (for example the macOS Keychain) is not protected by this change; the list is a list. A later provider slice must add its own path and a test.

## Can a failed migration lose or alter a pending approval?

Not by the paths tested; each is covered by `test/sqlite-migration.test.ts`.

- The v1 to v2 migration is additive. It adds a nullable `updated_at` column (existing rows keep `NULL`, meaning unknown) and a `schema_history` table. No statement reads, rewrites, moves or deletes a row of `deliveries`, so an approval request, its binding and its version number cannot change.
- It runs in one `BEGIN IMMEDIATE` transaction, including `PRAGMA user_version`. A throw after any step (column, history table, history row, version) rolls back; the test checks, after each, that the version is still 1, the rows are byte for byte equal, the column and table are absent, and that the next start migrates cleanly and the pending approval keeps its request id.
- Before the transaction, when there are rows, the file is copied with `VACUUM INTO` to `deliveries.sqlite.v1-backup-<time>` (created with mode 0600 before any data is written, never overwritten; a retry makes another copy; only the newest three are kept). If the copy fails, nothing is migrated. The copy sits in the data directory, so the sandbox hides it like the database.
- The coordinator lock is taken before the database is opened, so two processes never migrate together. A crash mid-migration is covered by SQLite's journal: the transaction is atomic. **Not tested:** a real `kill -9` of a process in the middle of the migration; the test throws instead.
- A delivery in flight (killed after a commit) is read after the migration with the same state; reconcile still works from its record.
- Delivery records: schema 2 adds an `executions` list. Schema-1 records are read as having none, and are rewritten as schema 2 only by the next normal save. **A downgrade is not supported:** an older binary refuses a v2 database (`test/sqlite-migration.test.ts` applies the pre-S7.0 rule, user_version must be 1, to a migrated file) and schema-2 records.
- A database with any other version (for example 3) is still refused, unchanged.

## Other contracts

- **Untrusted text.** The model name and the raw usage come from the provider's answer, so they are untrusted: the model is cleaned and cut to 100 characters, and the raw usage keeps at most 20 top-level primitives (keys cut to 40, strings to 100, 2 KiB in all, otherwise `null`). S7b and the screens must still treat both as untrusted text and never render them as markup or use them as paths.
- **Failed runs and the cap.** A failed run (timeout, non-zero exit, output limit, unusable answer) is recorded with outcome `failed` when the adapter measured it. The record keeps at most 200 executions and counts the older ones in `executionsDropped`, so a total over `executions` must be reported as incomplete when that is above 0.
- **Execution record.** Written by the adapter from the run's own measurements and the provider's JSON answer, never by the agent's free text; strings are cleaned and length-bounded and the raw usage object is bounded as below. Missing usage is `null`, never 0. The version is `null` until a provider reports it (the real binary was never run).
- **Findings.** The new fields are optional and the answer parser still accepts only `id` and `summary`, so an agent cannot inject a `file` or `severity` yet; S7b must validate `file` as a path inside the working copy before it is shown or used.
- **`agent.provider`.** An unknown value is refused during configuration parsing and again in `contained()`, before anything is created; the message names the key and echoes at most 40 characters.
- **Screen routes.** Inside the token-protected API plugin; they return fixed empty DTOs with `available: false` and read no state.
