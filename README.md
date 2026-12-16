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
