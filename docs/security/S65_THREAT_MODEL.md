# S6.5 Threat Model: Integration of the Real Adapters

Safety gate for the composition that joins the adapters of S4 (Git), S5 (GitLab) and S6 (agent): `src/composition/` and `src/cli/real.ts`. It adds no new adapter and relaxes no gate of the earlier models ([S4](S4_THREAT_MODEL.md), [S5](S5_THREAT_MODEL.md), [S6](S6_THREAT_MODEL.md)); it covers what only exists when they meet. Nothing here was run against a real GitLab or the real Claude binary: tests use the in-process fake GitLab, a real temporary Git repository and the synthetic agent executable.

**Bottom line.** A real delivery is one configuration file plus one command. The file is validated whole before anything is built, holds no secret, and cannot weaken containment; the composition refuses on every combination listed below instead of falling back. The residual risks of S6 (macOS only, partial containment, same-user processes) are unchanged and apply in full.

## Assets and adversaries

Assets: the GitLab token (can push and open merge requests in the lab project), the delivery database and the approval decision, the repository's history, the developer's files and logins.

Adversaries: a **prompt-injected agent**; **repository content** (a malicious file or setting that tries to change which checks run or where the data lives); an **honest configuration mistake** (a data directory in the working copy, a token pasted into the file, a typo in the host); and a **composition mistake in code** (an adapter built by hand, outside `contained()`).

## Configuration trust

The configuration decides which checks are required, where the data lives, which host receives the token and which program is the agent. It is therefore trusted input and is protected as such:

| Control | Where |
|---|---|
| Outside the repository, checked by Git's own identity (symlinks, hard links, moved worktrees) | `GitRepository.contains()` in `composeReal` |
| Opened with `O_NOFOLLOW`; regular file, owned by the user, not writable by group or others; at most 64 KiB | `readConfigFile` |
| Unknown keys are refused at every level, so a typo or a smuggled option (`remote`, `launch`) cannot silently apply | `parseRealConfig` |
| `enableRealAgent: true` is required, and there is no fallback to a synthetic or uncontained agent | `parseRealConfig`, `composeReal` |
| Containment is never read from the file: a check's `launch` is set only by the composition | `contained()` |
| All paths absolute; data directory, agent home, runs directory and agent executable outside the working copy **and** the Git directory, and not nested in each other. Paths are compared by their on-disk spelling (`realpathSync.native`), so links and a different letter case on a case-insensitive disk (the macOS default) do not help; the adapters repeat the check. Every such refusal, the token source check and the "configuration/token file not in the repository" check happen **before anything is created** | `composeReal`, `contained()`, `ClaudeCodeAgent` |
| Host pinning: `https` bare origin, no userinfo, path, query or fragment; plain http only for loopback with an explicit flag; `group/project` path | `pin()` (S5), called first |
| Errors name keys, never values | `parseRealConfig` |

The configuration file and a token file are also **hidden from the agent and the checks** in the macOS sandbox (`hiddenPaths`), since the sandbox otherwise allows reading anywhere.

## Secret handling

- **Not in the configuration body (best effort).** The token is named by `token.env` (a variable *name*) or `token.file` (a path). Refused: any key whose name looks like a credential (`token`, `secret`, `password`, `apiKey`, `credential`, `private`) outside that one block; a `token.env` that is not an upper-case name or is a reserved name such as `PATH` (so a pasted value is refused, and not echoed); and any string value that **starts like** a known credential: a GitLab token prefix (`glpat-`, `gldt-`, ...), `sk-ant-`, a PEM private-key header, or URL userinfo. This is prefix and shape matching only: a token of another shape, or one written without its prefix under an innocent key, is **not** detected. The real protections are that the token source is a separate file or variable and that nothing reads the configuration body into a child.
- **Never in argv.** `parseRealArgs` is strict: `--token`, `--token=x`, a bare token, or any unlisted option exits with usage and starts nothing. Git receives the token only through its own environment, scoped to the pinned URL (S5).
- **Not reachable by the agent or the checks, through a file.** The agent child gets the S6 allow-list environment; `passEnv` may not include the token variable (refused at parse) and `GITLAB*`, `TOKEN`, `SECRET` names are refused by the adapter. A check's `env` and `token.env` may not name any variable the S6 adapter reserves (`PATH`, `HOME`, `LANG`, `TMPDIR`, `NODE_*`, `LD_*`, `DYLD_*`, `XDG_*`, `*PROXY*`, `LC_*`, `CLAUDE_CONFIG_DIR`; one shared list, enforced by the agent adapter, the Git adapter and the configuration), the token variable, or a credential-like name. A token file is hidden in the sandbox (tested: a required check can neither read it nor the configuration, nor write the data directory, while the same probe uncontained can).
- **An environment variable is refused while the sandbox is in use.** The environment of this process can be read by another process of the same user (reproduced for a check under the check profile, through the process-arguments sysctl on macOS; `/proc/<pid>/environ` on Linux), and a check runs arbitrary programs, so the earlier claim that a variable was "not reachable by checks" was wrong. `token.env` is therefore accepted only without a sandbox, with `allowUncontained`, and with a warning. A token that a check obtained could be written into the working copy, where it would be committed and pushed after an inattentive approval.
- **During a push** the token is in the environment of the Git child (`GIT_CONFIG_VALUE_0`, a Basic header scoped to the pinned URL), so another process of the same user can read it for the duration of the push (the S5 residual risk, unchanged). The sandbox does not prevent this: it limits files and network, not reading another process. A check that leaves a background process behind could poll for it; the S4 process cleanup is best effort.
- **Not in logs, errors or records.** Tested end to end with a wrong token and with the right one: the token appears in no thrown error, delivery event, SQLite record or file under the lab directories, nor in the agent's environment or arguments. Output of checks goes to the terminal only (`checkOutput: inherit`) and the checks never receive the token.
- **The control-center token** stays in memory and in the printed link (S6). `serve` with real adapters writes nothing under the data directory (tested).

## The approval path (S6 guarantee kept)

Unchanged by design: the approval credential is generated per start, held in server memory and never written, exported or passed. The composition adds two things: (1) the control-center port is added to `deniedLocalPorts` **before** the agent and the checks are composed, so on macOS neither can connect to it (tested: every attempt fails to connect); (2) the data directory, token file and configuration are hidden from both. Tests run the S6 scanning agent as a child of the composed adapter against a control center over the real backend, with the port left open: it reads the data directory, its environment, its arguments and the process listing, tries every 64-hex candidate and no token, and every attempt gets 401; a control puts the token where the agent can read it and the same agent authenticates, so the test can fail. Real deliveries cannot be started from the browser (a synthetic start is refused), and `start` runs in a process that has no server at all.

## Composition mistakes

| Mistake | Control |
|---|---|
| Adapters built by hand, outside the root | The root is the only code that builds them; `serve` and `demo` (synthetic) never import it. Nothing prevents a future caller from bypassing it: review rule, not a technical control |
| `contained()` returns an uncontained agent without `allowUncontained` | `composeReal` refuses (tested with a mocked `contained`) |
| `contained()` returns contained but a check lacks its launcher | `composeReal` refuses (tested) |
| Token in `token.env` with the sandbox | Refused (above); `token.file` only |
| Linux or any system without a sandbox | Refused unless `allowUncontained: true`; then a warning that the agent and the checks can write the database, approve and read credentials. Refusal tested with the platform answer forced, and on Linux CI for real |
| GitLab API and Git remote pointing at different hosts | Both come from one `createLab(pin(config))` |
| Repository's own remotes or settings redirect the push | S4/S5 controls (the URL is never read from the repository) |
| Control center not told which port to protect | The CLI passes the port into the composition; a different `--port` than the one composed cannot occur in one process |
| Two orchestrators on one data directory | The SQLite coordinator lock (S2); `start` and `serve` run one after the other |

## Remote writes and crashes

The only remote writes remain S5's: a normal push of one revision to one non-protected branch, and opening one merge request. After a crash at any point the delivery is `Blocked` and `reconcile` is a human command (S2); the workflow observes before it acts, so: crash after the push publishes nothing twice and opens one merge request; crash after the merge request was created, or a lost response, finds it instead of creating another (all tested end to end over real Git and the fake GitLab, with a new store handle and new adapters as after a restart). Tests also cover the case where the record is **not** saved after the effect (the store stops accepting saves, standing in for `SIGKILL`): the record stays `Active` mid-step, and `reconcile` after a restart yields one commit, one remote branch and one merge request, for a kill after the push and after the merge request. These are in-process simulations, not a killed child process. A real `SIGKILL` in the middle of the agent is covered by S6's watchdog and records; this slice did not repeat it.

## Residual risks (honest list)

1. Everything in the S6 list: no containment outside macOS, partial containment on macOS, code the agent writes runs later outside the sandbox, the agent reads whatever the user can read outside the hidden list.
1a. **The whole environment of the orchestrator is readable by a required check** (same-user process listing, as for the token variable), not only the GitLab token: an `ANTHROPIC_API_KEY` exported for `passEnv`, or any cloud or GitHub credential in the shell, can be read. Mitigations are procedural: the README starts the command with `env -i` and prefers the agent-home login over `passEnv`, and `composeReal` warns at start, naming (never showing) credential-like variables it finds. Nothing prevents it technically.
2. **Environment-variable token source** (only possible without a sandbox) is visible to same-user processes (above). A leaked project token can push to any non-protected branch and open merge requests in the lab project until it expires; use a short expiry and revoke it.
3. **Never run against a real GitLab or the real Claude binary.** The REST shapes, the project's protected-branch and approval settings, pipeline evidence and Claude's flags are verified only against fakes. The README procedure is the first real run.
4. Checks have no network (macOS), so a suite that needs a local server fails; that is deliberate.
5. The browser tab shows the real delivery as real but there is no second confirmation before **Approve**: a person must read the diff of the working copy first (including new and ignored files).
6. The poll of GitLab evidence (every 30 s while a delivery is monitored) has no backoff.
7. A bypass of the composition root by future code is not technically prevented.
8. Linux behavior was exercised only through the forced-platform test and CI.
