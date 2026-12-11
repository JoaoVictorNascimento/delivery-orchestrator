# M02.1 Environment Inventory

**Round 2 observed:** 2026-11-26. Round 1 observations from 2026-11-25 are retained where they differ. Authentication outputs, hostnames, account identifiers, and remote URLs are withheld.

## Host and tools

| Item | Round 2 observation | Status |
|---|---|---|
| Operating system | macOS 26.5.2, Darwin 25.5.0, arm64 | Reproduced |
| Node.js | v22.17.1 | Reproduced |
| npm | 10.9.2 | Round 1 observation |
| pnpm | 11.12.0 | Round 1 observation |
| Yarn | 1.22.22 | Round 1 observation |
| Git | 2.51.0 | Reproduced |
| Python | 3.13.5 | Reproduced |
| Cursor Agent CLI | `agent` and `cursor-agent` resolve to `~/.local/bin`, version `2026.11.22-e9042b2` | Reproduced. Round 1 did not find the executable on PATH. |
| Cursor editor CLI (`cursor`) | Not found on PATH | Unchanged |
| Codex CLI | `codex-cli 0.172.0` via the Node shim on PATH and the Homebrew cask binary. Round 1 used extension-provided `0.169.0-alpha.11.1`. | Reproduced as a standalone CLI |
| GitLab CLI | `glab 1.133.0` | Reproduced. Round 1 did not find it. |
| Git remotes in this repository | One remote named `origin`; URL withheld. No fetch or push was performed. | Unchanged |
| Keychain tool | `security` is available. A disposable file keychain was created and removed. The login keychain was not modified. | Observed |

## Authentication

These are independently reproduced results, separate from the product-owner report.

| Integration | Reproduced result | Not established |
|---|---|---|
| Cursor Agent | `agent status` reports a logged-in session. `agent about` reports subscription tier `Pro+` and model `Auto`. A structured event named the API key source `login`. | Account email is withheld. No API key was printed or added. |
| Codex | `codex login status` printed `Logged in using ChatGPT`. | A successful run is not treated as proof of a particular billing plan or remaining quota. |
| GitLab CLI | Authenticated session can GET the version and current-user endpoints. Token metadata lists scopes `read_api`, `read_user`, and `read_repository`. The token is active. | The product-owner report named only `read_api` and `read_user`. This round also observed `read_repository`. Identifiers, token name, addresses, and expiry were not retained. |
| GitLab MCP in this agent session | `whoami` returned HTTP 403 for `GET /user`. | The MCP credential is not the same working credential as `glab`. No project list was requested through either path. |

`glab auth status` reports API calls over HTTPS and Git operations over SSH. A read-only API token therefore does not, by itself, prove that Git push is impossible. No push was attempted.

## Skills

- The four interim delivery skills are present in the operator Downloads directory and are absent from this repository, `~/.cursor/skills`, and `~/.codex/skills`. Their installed copies were not modified.
- No Finding skill is installed in this repository or those user skill directories. A corporate skill tree exists outside this repository. Its files were not opened, copied, or executed.
- Generic review fixtures created for this round live under `experiments/technical-feasibility/round2/generic_review/`.

## Agent interfaces

- Cursor non-interactive mode accepts `--print`, `--output-format text|json|stream-json`, `--workspace`, `--mode ask`, `--sandbox enabled|disabled`, `--resume`, and `--trust`. A disposable directory is rejected until `--trust` is supplied. `--trust` was used only for disposable directories.
- Codex `exec` accepts `--json`, `--sandbox read-only|workspace-write|danger-full-access`, `-C`, `--ephemeral`, `--ignore-user-config`, `--output-schema`, and `resume`. `danger-full-access` was not used. User config was not modified. `--ignore-user-config` avoids loading `~/.codex/config.toml` while still using the existing login.
- `codex app-server --help` exposes an experimental app-server command family. It was not started. The Python module `openai_codex` and the npm package `@openai/codex-sdk` are not installed. No package was installed for this round.

## Repository state

Branch `main` tracks `origin/main`. Pre-existing user modifications included design and product documents, deletion of `examples/design/index.html`, and untracked prototype files. Those changes were left in place. Round 2 adds research documents and `experiments/technical-feasibility/round2/`.

## Official references

- [Codex non-interactive mode](https://developers.openai.com/codex/non-interactive-mode)
- [Codex App Server](https://developers.openai.com/codex/app-server)
- [Codex SDK](https://developers.openai.com/codex/sdk)
- [Cursor CLI](https://cursor.com/docs/cli/using)
- [GitLab Merge Requests API](https://docs.gitlab.com/api/merge_requests/)

Documentation describes product surfaces. It does not replace the local executions recorded in the POC reports.
