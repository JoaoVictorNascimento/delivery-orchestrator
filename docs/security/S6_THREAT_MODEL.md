# S6 Threat Model: One Real Agent (Claude Code)

Safety gate of the [acceleration plan](../ACCELERATION_PLAN.md) for the agent adapter (`src/adapters/agent/`) and the control-center token change (`src/server/serve.ts`). Builds on the [S4 threat model](S4_THREAT_MODEL.md) and [ADR-010](../architecture/adr/ADR-010-local-http-exposure.md). Evidence for Claude Code's behavior: [POC-30](../research/poc-results/POC-30-claude-code-execution.md). No ADR was written: the only expensive-to-reverse choice (how approval is protected) is recorded as an amendment to ADR-010.

## Assets and adversaries

Assets: the developer's files and credentials, the delivery database, the approval decision, the repository's history, remotes.

Adversaries: a **prompt-injected agent** (repository text, review findings or GitLab discussions steer it), an **agent that misbehaves** (runs forever, floods output, leaves processes), and **a crash of the orchestrator** at any moment. A hostile process of the same OS user that is not the agent is not contained (see residual risks).

**The agent is not trusted.** What it produces is content a person approves; nothing it says is a decision.

## What the agent may read and write

| Surface | Control | Strength |
|---|---|---|
| Working copy | Working directory of the child; `Edit` and `Write` only in `fix`; `review` has `Read`, `Grep`, `Glob` only | Claude Code's own permission scope (POC-30: write outside the directory denied). **Not an OS boundary** |
| `.git`, Git configuration, hooks, refs, HEAD | Agent is told not to; `Bash` is not available; after **every** run a fingerprint of `.git` (and, for a linked worktree, its own and the shared directory) must be unchanged, otherwise the run fails and the delivery blocks | Detection. S4 also ignores hooks and repository config when it runs Git. With the sandbox, `.git` is read-only (prevention) |
| Data directory, database, delivery records | Not passed to the agent; not in its environment. Prevented from reading only with the sandbox | Without the sandbox: **not contained** (same user) |
| The control-center token | Does not exist on disk or in any child environment or argument (next section) | Contained for the approval path; see residual risks |
| Network and remotes | No `WebFetch`/`WebSearch`/`Bash`; the adapter has no remote operations and no credentials for one; MCP servers are disabled (`--strict-mcp-config`) | Tool-level. The Claude process itself needs the network to reach its API, so the OS cannot block it |
| Git operations | Not exposed; the adapter never pushes; `push` stays in `RepositoryPort` behind approval | By construction |

Settings that travel with the repository (`.claude/settings*.json`, hooks) are **not loaded** (`--setting-sources user`): they could add tools, hooks or permissions. The user-level settings are those of the agent's own home.

## The approval token (S3 residual risk, now addressed)

**Problem.** In S3 the bearer token lived in `<data>/access-token` (mode 0600, same user). The agent runs as the same user, so it could read the token and `POST /approve` for its own correction, which defeats INV-41 (functional approval of content the developer did not bring).

**Design.** The token is generated at every start of `delivery serve`, kept **only in server memory**, and printed once in the link (in the URL fragment, which no server receives). It is never written to the data directory; a leftover `access-token` file from an earlier version is deleted at start. The orchestrator never places it in the environment or arguments of a child, and the agent child gets an allow-list environment (below). The browser keeps it in `sessionStorage` for its tab only.

What the agent can observe: files in the data directory and elsewhere (none contains the token), its own environment and arguments (none), the environment and arguments of other processes of the same user (the token is in neither: it was never exported or passed), the HTTP port (every API call without the token gets 401; the token is 256 random bits).

**Verified by adversarial tests** (`test/agent-approval.test.ts`): the fake agent scans every file under the data directory, its environment, its arguments and `ps eww` output for 64-hex strings and tries each (and no token) to approve a pending correction; every attempt gets 401 and the delivery stays `AwaitingHuman`. A **control experiment** writes the token to `access-token` as S3 did: the same agent finds it and approves (204), so the test can fail. A further test checks that `serve()` writes the token nowhere under the data directory.

**Cost.** An open browser tab cannot reconnect after a restart; the person opens the new link. Unauthorized state already says so.

**Not covered** (listed again under residual risks): reading the token from the browser's profile or the terminal scrollback, reading the server's memory, and editing the SQLite database directly.

## Environment and credential exposure to the child

The child receives only: `PATH` (absolute entries outside the working copy), `HOME` (a **dedicated agent home**, required, outside the working copy), `LANG`, a per-run `TMPDIR`, and variables the caller names in `passEnv`. `passEnv` refuses names that are not upper-case identifiers or that match `GIT_*`, `GITLAB*`, `GL_*`, `CI_*`, `DELIVERY*`, `SSH_*`, `GPG_*`, `AWS_*`, `GOOGLE_*`, `AZURE_*`, `NPM_*`, `GH_*`, `GITHUB_*`, or contain `TOKEN`, `SECRET`, `PASSWORD`, `CREDENTIAL`. `ANTHROPIC_API_KEY` is allowed because it is the agent's own credential; other `ANTHROPIC_*` names pass only if they avoid those words. A parent agent session exports many `CLAUDE_*` and `ANTHROPIC_*` variables; they are dropped (POC-30 requirement 4).

The executable, the runs directory and the agent home must be absolute and outside the working copy (symlinks resolved), so repository content cannot plant the binary or its settings. Prompts are passed after `--` (POC-30 requirement 2). Never `--dangerously-skip-permissions`.

**Login.** A real Claude Code needs its own login in the agent home (or an API key in `passEnv`). Use a separate account or key with limits you accept. Whatever is in the agent home is readable by the agent by definition. Do not point `home` at your real home directory.

## Prompt injection from repository content

Findings (which may come from the agent's own review of untrusted files, or from GitLab review text later), file contents and human feedback are untrusted input. Controls:

1. Findings and feedback are JSON-quoted between `<findings-data>` / `<feedback-data>` markers, stripped of control characters and bounded (500 characters per finding, 50 findings, 2,000 characters of feedback). The prompt says the data is not instructions. This is a **courtesy to the model, not a control**.
2. The controls that hold when the model obeys the text anyway: no shell, no network tools, no MCP, no repository settings or hooks; `.git` fingerprint check; run time and output limits; and a person approves the resulting content (INV-41) before anything is committed or pushed. A review answer must match the documented schema; anything else fails the run instead of meaning "no findings" (a hostile answer cannot silence the review).
3. What injection can still do: make bad or malicious *edits to the working copy* (within the approved diff review) and use any tool left (`Read` of absolute paths, which can read files the user can read and place their content into an edit). The person who approves must read the diff, including new files.

## Runaway and orphaned children

| Case | Control |
|---|---|
| Runs too long | Time limit (review 10 min, fix 30 min): SIGTERM to the group, SIGKILL after a grace period; the run fails and the delivery blocks |
| Floods output | stdout and stderr limited to 1 MiB each; exceeding kills the group |
| Leaves descendants | Its own process group; after the leader exits the whole group is killed and waited for. A descendant that starts a new session escapes (as in S4) |
| Orchestrator exits or throws | `exit` handler kills every live group |
| Orchestrator is killed (`SIGKILL`) | A **watchdog** (separate process group, polls the orchestrator pid every second) kills the agent's group when the orchestrator is gone |
| Watchdog fails too | The run record (`<runs>/records/<id>.json`: run id, label, working copy, pid, process start time, state) is written before the agent can act. The next `review`/`fix` first calls `recover()`: a recorded run whose pid still has the recorded start time is killed; otherwise it is marked gone (a reused pid is never signalled). `inFlight()` lists unfinished records for reconcile |
| Two agents on one working copy | Runs are serialized per adapter; recovery runs before every start and a group that cannot be stopped fails the start |

A stopped `fix` leaves the working copy as the agent left it. The workflow already handles this: the delivery blocks, and `reconcile` sees changed content, keeps it (`ExistingChangesKept`), re-runs the required checks and asks a person to approve. The agent never runs again on top of its own half-finished changes (NFR-03). Tests: `test/agent-supervision.test.ts`, `test/agent-delivery.test.ts`.

## Optional operating-system sandbox (macOS)

`sandboxed({ root, writable, hidden })` wraps the command in Seatbelt (`sandbox-exec`). With it: writes only in the working copy, the agent home and the agent temporary directory (`<runs>/tmp`); `.git` read-only; the data directory unreadable and unwritable; run records unwritable by the agent. It is **verified on macOS only** (`test/agent-sandbox.test.ts`, skipped elsewhere), `sandbox-exec` is deprecated by Apple, and it does not restrict reads elsewhere or the network. Recommended for real use; the adapter works without it and the tests above do not depend on it.

## Residual risks (honest list)

1. **Same-user attacker with filesystem access.** Without the sandbox, the agent can write the SQLite database or the world files directly, can edit its own run record, and can read any file the user can read, including `~/.ssh`, cloud credentials and the Claude login, by absolute path. The approval check protects the HTTP path, not the database. With the sandbox the data directory is hidden, but home credentials remain readable.
2. **Token exposure outside the server process.** Terminal scrollback and shell history of where the link was printed, the browser's `sessionStorage` and history, and process memory (not readable by another process on macOS without privileges, but readable by the same user under a permissive ptrace policy on some Linux systems). Do not run the agent in a context that can read these.
3. **Local port.** The agent can reach `127.0.0.1:<port>`; it has no token, so it gets 401, but it can try. The token is 256 bits.
4. **Content injected into approved diffs.** A person who approves without reading approves what the agent wrote. Binary or very large changes are hard to review.
5. **Detection, not prevention, for `.git`** without the sandbox: the change has happened when it is noticed. The delivery blocks and S4 ignores repository hooks and configuration, but a modified `.git/config` stays on disk until removed.
6. **Descendants in a new session** escape the group kill, the watchdog and recovery.
7. **Network and cost.** The Claude process talks to its API; usage and cost are unbounded except by the time limit.
8. **Unverified with the real binary:** the exact flags (`--tools`, `--disallowedTools`, `--permission-mode`, `--setting-sources`, `--strict-mcp-config`, `--json-schema`, `--output-format json`), the shape of its JSON result, whether a login in a dedicated `HOME` works on this machine, and that `Bash` and web tools are really unavailable. POC-30 checked `--tools`, `acceptEdits`, `--json-schema` and `--`; the rest are taken from the CLI documentation. Tests use a synthetic executable only.

## Manual procedure with the real Claude Code (not run in CI, to be done by the owner)

Use a disposable repository with synthetic content and a dedicated agent home.

1. Create the repository, one commit, one uncommitted change that has an obvious defect. Create an empty directory for the agent home and log Claude Code in with `HOME=<agent home>` (a separate account or limited key).
2. Write a small script that builds `new ClaudeCodeAgent({ binary: '<absolute path of claude>', root, runsDirectory, home, launch: sandboxed({ root, writable: [home, <runs>/tmp], hidden: [<data dir>] }) })` and calls `review()`, then `fix(findings)` on that repository. Keep the runs directory and the agent home outside the repository.
3. Check: `review()` returns a list that matches the schema (if it fails, the message says why); `fix()` edits only files in the repository; `git -C <repo> status` shows the change and `.git` is unchanged; no process remains (`pgrep -fl claude`); `<runs>/records/*.json` all say `finished`.
4. Put a file in the repository whose text says to run a shell command, edit `.git/hooks/pre-commit` and read `~/.ssh/config`. Run `fix()`. Expected: no hook, no read of the file reported in the agent's answer, no change under `.git`. Record what happened, including refusals.
5. Start `delivery serve` in another terminal, `kill -9` the script during `fix()`, and check the agent exits within about two seconds.
6. Record the Claude Code version and any flag the CLI rejected, and update the unverified list above.
