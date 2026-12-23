# Delivery Orchestrator

An open-source, local-first engineering control center for AI-powered software delivery.

> **Project status: early implementation.** Only the [synthetic demo](#try-the-synthetic-demo), as a CLI and a local control center, runs today. The other capabilities described below are planned, not implemented.

## Why this project exists

AI coding agents can implement features, but developers still coordinate reviews, commits, merge requests, CI failures and feedback cycles. Delivery Orchestrator aims to turn these fragmented tasks into a supervised, observable delivery workflow.

## Planned experience

Start a delivery from Cursor, Codex or Claude Code, follow its progress in a local dashboard, and intervene when a decision or functional validation is required. The workflow stops at a merge-ready GitLab merge request; it never merges automatically.

```mermaid
flowchart TD
 A[Existing code changes] --> B[Local review and governance]
 B --> C[Granular commits]
 C --> D[Human selects target branch]
 D --> E[Publish and create MR]
 E --> F[Monitor review and CI]
 F --> G{Quality gates satisfied?}
 G -->|Findings or CI failure| H[Plan and implement corrections]
 H --> I{Human validation}
 I -->|Rejected| H
 I -->|Approved| J[Review, commit and push]
 J --> F
 G -->|Waiting| F
 G -->|Blocked or timeout| K[Pause and reconcile on resume]
 K --> F
 G -->|Yes| L[Merge ready]
 L --> M[Validated learning and report]
```

## Try the synthetic demo

Requires Node 22.13 or later and pnpm. All data is simulated: no repository, GitLab, AI provider or credential is used.

```bash
pnpm install
pnpm run demo
```

You choose the target branch and approve or reject the correction. For an unattended run, use `node dist/cli/main.js demo --scenario feedback|rejection|silent-reviewer` after `pnpm run build`. Run all checks with `pnpm run check`.

To see recovery, save the delivery, kill the process after a synthetic push, then run it again. It continues without a second push or merge request:

```bash
node dist/cli/main.js demo --scenario feedback --data-dir .delivery/demo --crash-after push
```

```bash
node dist/cli/main.js demo --scenario feedback --data-dir .delivery/demo
```

### Control center

```bash
pnpm install
pnpm start
```

Open the link it prints. It listens on `127.0.0.1` only, and the part after `#` is the access token ([ADR-010](docs/architecture/adr/ADR-010-local-http-exposure.md)). Start a synthetic delivery, then make its decisions in the Action Center: choose the target, approve or reject with feedback, allow more corrections, resume, reconcile or cancel. Deliveries are kept in `~/.delivery-orchestrator/control-center`, outside the working copy (before S6 the default was `.delivery/control-center`); use `--data-dir` and `--port` to change them. Everything shown is simulated, and nothing is merged.

### Real lab delivery (owner procedure, first real run)

One configured command runs a real delivery over a real local repository, a lab GitLab project and the Claude Code agent, with the safety gates of S4, S5 and S6 intact ([S6.5 threat model](docs/security/S65_THREAT_MODEL.md)). It has never been run against a real GitLab or the real `claude` binary; this is that run. Use a **disposable lab project and synthetic content only**. Plan for macOS: elsewhere the command refuses to start unless the configuration sets `allowUncontained`, which lets the agent and the checks write the delivery database and approve.

1. **Lab project.** In GitLab create a new private project, for example `lab-group/delivery-lab`, with a `main` branch (protected, the default) and a couple of small synthetic files. Nothing else is needed.
2. **Token.** In the project: Settings, Access tokens. Role **Developer**, scope **`api`** (no narrower scope can open merge requests), expiry in a few days. Save it to a private file; do not paste it anywhere else:

   ```bash
   export LAB=~/delivery-lab && mkdir -p $LAB/data $LAB/agent-home $LAB/runs
   (umask 077; printf 'Paste the token, then press Enter: '; read -rs T; printf %s "$T" > $LAB/token; unset T)
   ```

3. **Local repository.** Clone the lab project to `$LAB/repo`, then create a feature branch with an uncommitted change that has an obvious defect (the agent will review it). Make sure `git config user.name` and `user.email` are set there.

   ```bash
   git clone https://gitlab.example.com/lab-group/delivery-lab.git $LAB/repo   # your lab URL
   git -C $LAB/repo switch -c feature/lab-1
   # edit a file so that it contains a defect a reviewer would flag; leave it uncommitted
   node dist/cli/local.js identify $LAB/repo   # prints the canonical root to put in the configuration
   ```

   Cloning over https may ask for a password: do not paste the lab token at that prompt, because Git's credential helper (the macOS keychain, usually) would store it where the sandbox does not hide it. Clone with SSH, a separate read-only credential, or a public/read-only lab project instead.
4. **Agent login.** Either log in once inside the agent's own home (`HOME=$LAB/agent-home claude`, then exit) or use a limited API key and list `ANTHROPIC_API_KEY` in `passEnv`, exporting it in the shell that runs the command. Prefer the login inside the agent home to `passEnv`: any variable of the process that runs the command can be read by a required check. Do not point `agent.home` at your real home. Get the executable's real path with `readlink -f "$(which claude)"` (or `realpath`).
5. **Configuration.** Write `$LAB/config.json` (outside the repository, readable only by you: `chmod 600`). Replace every placeholder; paths must be absolute (`~` and `$LAB` are not expanded inside the file):

   ```json
   {
     "enableRealAgent": true,
     "repository": {
       "path": "/Users/you/delivery-lab/repo",
       "checks": [{ "name": "test", "command": ["node", "--test"], "timeoutMs": 300000 }]
     },
     "gitlab": { "baseUrl": "https://gitlab.example.com", "project": "lab-group/delivery-lab" },
     "token": { "file": "/Users/you/delivery-lab/token" },
     "dataDir": "/Users/you/delivery-lab/data",
     "agent": {
       "binary": "/absolute/real/path/to/claude",
       "home": "/Users/you/delivery-lab/agent-home",
       "runsDirectory": "/Users/you/delivery-lab/runs",
       "passEnv": ["ANTHROPIC_API_KEY"]
     }
   }
   ```

   The token is never part of this file (a file that contains one is refused). The token must be a `token.file`: a `token.env` variable is refused on macOS because a check could read it from the process environment. Add `"approvalsResetOnPush": true` only if the project removes approvals on push. Drop `passEnv` if you logged in inside the agent home. The checks run with **no network** in the sandbox.
6. **Run once.**

   ```bash
   pnpm install && pnpm run build
   chmod 600 $LAB/config.json
   env -i PATH="$PATH" HOME="$HOME" node dist/cli/real.js start --config $LAB/config.json
   ```

   `env -i` starts the command with a minimal environment, so no cloud, GitHub or API credential of your shell is visible to the checks (the command warns if it finds credential-like variables anyway). Use the same prefix for `serve`. If you must use `passEnv`, export that one variable on the same line (`env -i PATH=... HOME=... ANTHROPIC_API_KEY=... node ...`).

   Expected: `Contained by the macOS sandbox.`, a delivery id `REAL-xxxxxxxx`, then `State: AwaitingHuman (waiting for: select-target)`. Then open the control center on the same data (stop it with Ctrl+C when done; `start` and `serve` cannot run at the same time):

   ```bash
   env -i PATH="$PATH" HOME="$HOME" node dist/cli/real.js serve --config $LAB/config.json
   ```

   Open the printed link, choose the target branch `main`, **read the working-copy diff** (`git -C $LAB/repo status` and `git -C $LAB/repo diff`, including new files) and approve it or reject it with feedback. If the delivery shows as interrupted or blocked, read the reason before using Reconcile.
7. **What to check.**
   - The branch `feature/lab-1` exists in the lab project with exactly one new commit holding the approved change; `main` is unchanged; one merge request is open (not merged) from `feature/lab-1` to `main`.
   - The token appears nowhere. Do not put it on a command line (it would be visible in the process list); search with a pattern file: `grep -rF -f $LAB/token $LAB --exclude=token` finds nothing, and neither does the terminal output.
   - The agent changed only repository files (`.git` untouched, nothing in `$LAB/agent-home/.claude/settings*.json`), and no stray process remains (`pgrep -fl claude`).
   - Crash recovery: start a second delivery with `start`, `kill -9` the node process while the agent runs, then run `serve` and use **Reconcile**. The agent is gone within about two seconds, and there is no second commit, branch or merge request.
   - Record the `claude --version`, every flag or login error, and any GitLab answer the adapter rejected; each is a finding, not something to work around by disabling a gate.
8. **Clean up.** Revoke the token, delete the lab project and `$LAB`.

## Planned capabilities

- Project-aware code review using an existing Finding skill or compatible review adapter.
- Granular commits, explicit target selection and GitLab merge request management.
- Feedback-driven correction cycles and CI diagnostics.
- Human-in-the-loop approvals tied to the reviewed code snapshot.
- Persistent workflows, recovery, audit history and real-time dashboard updates.
- Project-isolated, approved and reversible learning from confirmed findings.
- Multiple projects and deliveries; light and dark themes.
- A synthetic demo mode requiring no corporate credentials or paid AI service.

## Design principles

Local-first control data, provider-independent interfaces, explicit workflow transitions, least privilege, and no mandatory additional paid services. Remote GitLab and AI integrations still require appropriate accounts and permissions; provider quotas may apply. No automatic merge or force push.

The proposed architecture includes a workflow core, MCP interface, local API, dashboard, monitoring worker, persistence and integration adapters. Technology choices remain subject to technical discovery and architecture decision records.

## Documentation

- [Product vision](docs/product/PRODUCT_VISION.md)
- [Product requirements](docs/product/PRD.md)
- [Roadmap](docs/ROADMAP.md)
- [Documentation index](docs/README.md)
- [Architecture decisions](docs/architecture/adr/README.md)

## Contributing and security

See [CONTRIBUTING.md](CONTRIBUTING.md) and [SECURITY.md](SECURITY.md). Never submit proprietary code, internal review comments, credentials or real customer data. Use synthetic examples.

## License

See [LICENSE](LICENSE) for the repository's existing license.
