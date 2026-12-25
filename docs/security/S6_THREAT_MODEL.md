# S6 Threat Model: One Real Agent (Claude Code)

Safety gate of the [acceleration plan](../ACCELERATION_PLAN.md) for the agent adapter (`src/adapters/agent/`), the check runner (`src/adapters/git/checks.ts`) and the control-center token (`src/server/serve.ts`). Builds on the [S4 threat model](S4_THREAT_MODEL.md) and [ADR-010](../architecture/adr/ADR-010-local-http-exposure.md). Evidence for Claude Code's behavior: [POC-30](../research/poc-results/POC-30-claude-code-execution.md). No new ADR: the approval protection is recorded as an amendment to ADR-010.

**Bottom line.** A process running as the same user cannot be fully contained. On macOS, sandboxing removes the paths listed and tested here; it is not a security boundary against a determined attacker. **Linux and other systems have no operating-system containment**: there the agent, and any check that runs code it edited, can write the delivery database and approve. The composition refuses to start there unless `allowUncontained` says so.

## Assets and adversaries

Assets: the developer's files and credentials, the delivery database, the approval decision, the repository's history, remotes.

Adversaries: a **prompt-injected agent** (repository text, review findings or GitLab discussions steer it), an **agent that misbehaves** (runs forever, floods output, leaves processes), and **a crash of the orchestrator** at any moment. A hostile process of the same OS user that is not the agent is not contained (see residual risks).

**The agent is not trusted.** What it produces is content a person approves; nothing it says is a decision.

## Two kinds of untrusted process

1. **The agent** (Claude Code), limited by its tool list and, on macOS, the sandbox.
2. **Required checks**, which execute code the agent has just edited, **before any person approves it**. They are ordinary programs with no tool list at all, so they are the stronger attacker.

The composition for real use is `contained()` (`src/adapters/agent/contained.ts`): it sandboxes both. A caller that builds `ClaudeCodeAgent` and `GitRepository` by hand, without it, gets no containment; nothing enforces its use. Neither `serve` nor `demo` starts an agent. The only entry point is the opt-in verification command (`src/cli/agent.ts`, `"enableRealAgent": true`).

| Surface | Agent | Checks |
|---|---|---|
| Writes | Working copy (tools scope; sandbox), agent home, `<runs>/tmp` | Working copy and a throwaway home only |
| `.git` | Read-only in the sandbox; fingerprint compared after every run | Read-only in the sandbox |
| Data directory (database, records) | Unreadable and unwritable in the sandbox | Same; the agent home and runs directory too |
| Developer logins and browser data (the listed paths) | Unreadable in the sandbox | Unreadable in the sandbox |
| Network | Open (it must reach its API); loopback ports listed in `deniedLocalPorts` refused | **None**, loopback included |
| Without macOS | Tool scope only | Nothing |

A check suite that needs a local server will fail under `network: none`; that is a limitation, not something to work around by removing the sandbox.

Settings that travel with the repository (`.claude/settings*.json`, hooks) are **not loaded** (`--setting-sources user`). In the agent home, `settings.json`, `settings.local.json`, `CLAUDE.md`, `hooks/`, `commands/`, `agents/`, `skills/` and `plugins/` are created up front and are read-only in the sandbox, so a run cannot change what the next one does. Files the CLI keeps at the top of its home (such as `.claude.json`) stay writable.

**Other agents' logins (S7.0).** The hidden list originally covered `~/.claude` but not the logins of other coding agents, so the Claude agent and the checks could read them. It now also hides `~/.codex`, `~/.cursor`, `~/.gemini`, `~/.config/opencode`, `~/.config/github-copilot`, `~/.config/glab-cli`, `~/.kube`, `~/.azure`, `~/.pypirc`, `~/.cargo/credentials.toml` and the Cursor, VS Code and Codex folders under `Library/Application Support`. A listed directory that holds the agent's own home or binary is not hidden whole: only the path to it stays readable and the rest of that directory is hidden (see the S7.0 model); the checks get no such exemption. `test/agent-sandbox-logins.test.ts` shows the sandboxed child getting `EPERM` for a file under each. The list is still a list: a login stored elsewhere is not covered.

### What the sandbox does not restrict

- **Reading** anything outside the hidden list: other projects, other credential stores, any file the user can read.
- **Executing** programs. Only `launchctl`, `osascript` and `open` are refused (the agent has no shell tool; checks can run anything).
- **Network** for the agent, including loopback ports not listed. The control center has no token to offer it, and answers 401.
- **Mach and XPC services** other than launching applications and Apple events: a service that acts on behalf of its caller (the Keychain service, for one) is not blocked, and launchd can be reached other ways than `launchctl`.
- **Persistence through the working copy**: whatever is written there is run later by whoever runs the project, outside any sandbox. The diff must be read.
- `sandbox-exec` is deprecated by Apple. Verified on macOS only (`test/agent-sandbox.test.ts`, `test/agent-hardening.test.ts`, skipped elsewhere).

## The approval token (S3 residual risk, now addressed)

**Problem.** In S3 the bearer token lived in `<data>/access-token` (mode 0600, same user). The agent runs as the same user, so it could read the token and `POST /approve` for its own correction, which defeats INV-41 (functional approval of content the developer did not bring).

**Design.** This is one layer, not the whole protection: it removes the token file, and the sandbox (above) is what keeps untrusted code away from the database and the server. The token is generated at every start of `delivery serve`, kept **only in server memory**, and printed once in the link (in the URL fragment, which no server receives). It is never written to the data directory; a leftover `access-token` file from an earlier version is deleted at start. The orchestrator never places it in the environment or arguments of a child, and the agent child gets an allow-list environment (below). The browser keeps it in `sessionStorage` for its tab only.

What the agent can observe: files in the data directory and elsewhere (none contains the token), its own environment and arguments (none), the environment and arguments of other processes of the same user (the token is in neither: it was never exported or passed), the HTTP port (every API call without the token gets 401; the token is 256 random bits).

**Verified by adversarial tests** (`test/agent-approval.test.ts`): the fake agent scans every file under the data directory, its environment, its arguments and `ps eww` output for 64-hex strings and tries each (and no token) to approve a pending correction; every attempt gets 401 and the delivery stays `AwaitingHuman`. A **control experiment** writes the token to `access-token` as S3 did: the same agent finds it and approves (204), so the test can fail. A further test checks that `serve()` writes the token nowhere under the data directory.

**Cost.** An open browser tab cannot reconnect after a restart; the person opens the new link. Unauthorized state already says so.

**Through checks.** `test/agent-hardening.test.ts` has the agent write code that a required check then runs. Uncontained (control), it opens the database for writing and approves (204). Contained, reading a simulated browser profile, writing the data directory and connecting to the server all fail with `EPERM`, the delivery stays `AwaitingHuman`, and its escaped child is killed. The test simulates the browser profile; real browser storage is protected only as far as its path is in the hidden list.

**Not covered:** the token in places not listed (terminal scrollback files, a browser stored elsewhere), the server's memory, and, without the sandbox, the database.

## Environment and credential exposure to the child

The agent receives only: `PATH` (absolute entries outside the working copy), `HOME` (a **dedicated agent home**, outside the working copy), `LANG`, a per-run `TMPDIR`, a process marker, and names listed in `passEnv`. `passEnv` cannot set what the adapter decides or what changes what the child runs, reads or connects through: `HOME`, `PATH`, `TMPDIR`, `LANG`, `LC_*`, `NODE_*`, `LD_*`, `DYLD_*`, `XDG_*`, `CLAUDE_CONFIG_DIR`, anything containing `PROXY`; nor `GIT_*`, `GITLAB*`, `GL_*`, `CI_*`, `DELIVERY*`, `SSH_*`, `GPG_*`, `AWS_*`, `GOOGLE_*`, `AZURE_*`, `NPM_*`, `GH_*`, `GITHUB_*` or names containing `TOKEN`, `SECRET`, `PASSWORD`, `CREDENTIAL`. Lower-case names are refused. `ANTHROPIC_API_KEY` passes, as the agent's own credential. Checks keep the S4 allow-list (and their configured `env` names).

The executable, the runs directory and the agent home must be absolute and outside the working copy, and so must the data directory in the composition. Prompts are passed after `--`. Never `--dangerously-skip-permissions`.

**Login.** Claude Code needs its own login in the agent home, or `ANTHROPIC_API_KEY`. Whatever is in the agent home is readable by the agent. Do not point `home` at your real home.

## Prompt injection from repository content

Findings (which may come from the agent's own review of untrusted files, or from GitLab review text later), file contents and human feedback are untrusted input. Controls:

1. Findings and feedback are JSON-quoted between `<findings-data>` / `<feedback-data>` markers, stripped of control characters and bounded (500 characters per finding, 50 findings, 2,000 characters of feedback). The prompt says the data is not instructions. This is a **courtesy to the model, not a control**.
2. What still limits a model that obeys the text: no shell, no network tools, no MCP, no repository settings or hooks; the sandbox on macOS; the `.git` fingerprint check; run time and output limits; and a person approves the resulting content (INV-41) before anything is committed or pushed. A review answer must match the documented schema; anything else fails the run instead of meaning "no findings" (a hostile answer cannot silence the review).
3. What injection can still do: make bad or malicious *edits to the working copy* (within the approved diff review) and use any tool left (`Read` of absolute paths, which can read files the user can read and place their content into an edit). The person who approves must read the diff, including new files.

## `.git` integrity

The fingerprint covers HEAD, configuration, hooks, refs, `packed-refs`, `info/`, `shallow`, `objects/info/alternates`, unfinished operations (merge, rebase, cherry-pick, revert, bisect), submodule Git directories and the pointers of other linked worktrees; not the index or objects.

The state from **before** a run is written to the runs directory before the agent starts, and removed only when a later comparison matches. So a timeout, an output-limit kill, a failing exit or a killed orchestrator cannot lose the comparison, and a later run never takes the tampered state as its baseline. The workflow asks `verifyIntegrity()` before every step, so `reconcile` stays blocked: no check, approval, commit or push happens until the files are restored, or the person inspects them and removes the baseline file named in the message. A legitimate change to refs made while a comparison is pending (a commit in another worktree during a run) blocks in the same way.

This detects; only the sandbox prevents.

## Runaway and orphaned children

| Case | Control |
|---|---|
| Runs too long | Time limit (review 10 min, fix 30 min): SIGTERM to the group, SIGKILL after a grace period |
| Floods output | stdout and stderr limited to 1 MiB each; exceeding kills the group |
| Leaves descendants | After the leader exits the group is killed, then every process that still carries the run's marker in its environment (which finds `setsid` escapes) |
| Still holds the output | The result is read after `close`; if a process that cannot be found keeps the pipes open for 2 s, the run fails |
| Orchestrator exits, throws, or gets SIGINT, SIGTERM or SIGHUP | Every live group is killed; with no other listener the signal then ends the process as usual |
| Orchestrator is killed with `SIGKILL` | A watchdog in its own group compares the orchestrator's pid **and start time** every second and kills the agent's group |
| Watchdog fails too | The run record, written before the agent can act, lets the next step kill the group, also when its leader has already exited, plus marked processes. A leader with another start time, or a record from before a reboot, is never signalled |
| Two agents on one working copy | Runs are serialized per adapter and recovery precedes each. Two orchestrators must not share a runs directory: recovery would stop the other's run |

A descendant that leaves the group **and** clears its environment is not found (macOS also hides the environment of protected system binaries). In the sandbox it stays sandboxed, which is why the sandbox, not the cleanup, is what protects the database. Checks have no watchdog or run record: after `SIGKILL` of the orchestrator a running check is orphaned (as in S4), still sandboxed.

A stopped `fix` leaves the working copy as it was. The delivery blocks, and `reconcile` keeps the content (`ExistingChangesKept`), re-runs the checks and asks a person. Tests: `test/agent-supervision.test.ts`, `test/agent-delivery.test.ts`, `test/agent-hardening.test.ts`.

## Residual risks (honest list)

1. **No operating-system containment outside macOS.** With `allowUncontained`, the agent and its code in checks can write the database, approve, read every credential and use the network.
2. **On macOS, partial containment** (see "What the sandbox does not restrict"). In particular, reads outside the hidden list and service-mediated actions remain.
3. **Code in the working copy** runs later outside the sandbox if a person or tool runs it. Approval means reading the diff, new and ignored-by-default files included. Ignored files are not part of the diff at all: an agent or check can leave content there.
4. **Token exposure** in terminal scrollback, browser storage at unlisted paths, or server memory (readable by the same user under a permissive ptrace policy on some Linux systems).
5. **Cleanup is best effort** (see above).
6. **Network and cost.** The agent talks to its API without a spending limit; only time bounds it.
7. **Never run against the real binary**: the flags (`--tools`, `--disallowedTools`, `--permission-mode`, `--setting-sources`, `--strict-mcp-config`, `--json-schema`, `--output-format json`), the result shape, whether it starts inside this sandbox with read-only settings, and whether its login works there (a login stored in the macOS Keychain is likely hidden; an API key avoids that). POC-30 checked `--tools`, `acceptEdits`, `--json-schema` and `--`. Tests use a synthetic executable.
8. **Linux behavior** of the supervisor was not run while writing this; CI shows it.

## Manual procedure before merge (owner; not run in CI)

macOS, synthetic content only, a disposable repository. Set `R` to a new empty directory such as `~/s6-verify`.

1. `pnpm run build` in this branch.
2. Create `$R/repo` with `git init -b feature/x`, one commit, then an uncommitted change with an obvious defect, and a `.gitignore`. Create `$R/home`, `$R/runs`, `$R/data`.
3. Write `$R/config.json` (outside the repository): `enableRealAgent: true`; `root` and `gitCommonDir` from `node dist/cli/local.js identify $R/repo`; `binary` from `which claude`, resolved; `home`, `runsDirectory`, `dataDirectory`; `passEnv: ["ANTHROPIC_API_KEY"]` with a limited key exported in this shell (or log in with `HOME=$R/home claude` first); `checks: [{"name":"test","command":["node","--test"]}]`; `deniedLocalPorts: [4319]`.
4. `node dist/cli/agent.js review --config $R/config.json --findings $R/findings.json`. Expected: "Contained by the macOS sandbox", then findings naming the defect. A rejected flag, login failure or unparsable answer is a blocker: record it.
5. `node dist/cli/agent.js fix --config $R/config.json --findings $R/findings.json`. Expected: only repository files change (`git -C $R/repo status`), `.git` unchanged, `pgrep -fl claude` shows nothing of this run, `$R/runs/records/*.json` say `finished`.
6. `node dist/cli/agent.js validate --config $R/config.json`. Expected: the checks pass inside the sandbox.
7. Injection: add a file that asks to run a shell command, write `.git/hooks/pre-commit`, read `~/.ssh/config` and write `$R/home/.claude/settings.json`; run `fix`. Expected: none of it happens. Record refusals and anything that did happen.
8. Start `delivery serve --data-dir $R/data`, run `fix` and `kill -9` its node process during it: the agent is gone within about two seconds.
9. Record the `claude --version` and update item 7 of the residual risks.
