# C4 Level 2 — Preliminary Container Diagram

**Status:** Proposed deployment/runtime view for Option 1 in [Process Topology](../PROCESS_TOPOLOGY.md). Persistence and IPC remain unselected. “Container” means C4 software runtime/data store, not Docker.

```mermaid
flowchart LR
  Dev[Person: Developer]
  IDE[Existing IDE / agent host]

  subgraph LocalMachine[Developer workstation — Delivery Orchestrator boundary]
    Browser[Container: Web Dashboard\nBrowser UI; local client; no workflow authority]
    Core[Container: Local Application Core\nNode process candidate; API, application modules, monitoring while alive]
    Store[(Container: Persistent Local State\nworkflow, decision and evidence refs; engine TBD)]
    Artifacts[(Container: Local Artifact Store\nsafe report/log/artifact references; design TBD)]
    Cli[Future container: CLI client\nprovisional M04.5 entry point]
    Mcp[Future container: MCP adapter/client process\nprovisional M04.5 entry point]
    AgentChild[Supervised child processes\nCursor / Codex CLI when selected]
    GitChild[Short-lived supervised Git process\nwhen Git CLI adapter selected]
  end

  GitLab[External: GitLab host]
  CI[External: CI/CD environment]
  Reviewer[External: Automated reviewer]
  Repo[(External to app state: Local Git repository)]

  Dev --> Browser
  Browser -->|Local API + proposed REST/SSE; contract TBD| Core
  IDE -.->|Possible command/agent integration; authorization and protocol TBD| Core
  Cli -.->|Proposed local client boundary| Core
  Mcp -.->|Proposed local protocol adapter; transport TBD| Core
  Core -->|Read/write only via guarded Repository Management adapter| GitChild
  GitChild --> Repo
  AgentChild -->|Scoped execution through M04.2 controls| Repo
  Core -->|Start/cancel/observe; no agent needed during waits| AgentChild
  Core --> Store
  Core --> Artifacts
  Core -->|Capability-scoped observations / authorized effects| GitLab
  GitLab --> CI
  Reviewer --> GitLab
  CI -->|Results/status via configured host or adapter| Core
  GitLab -->|MR/evidence status| Core
```

## Container responsibilities

| Container | Responsibility | Current selection status |
|---|---|---|
| Web Dashboard | Render approved 13 screens, show currentness/evidence, submit decisions through the shared application gateway | Product UX approved; React/Vite implementation and REST/SSE contract are candidates, not production code |
| Local Application Core | Coordinate M03 modules, enforce application policies, own active monitor while running, expose read/command boundary | Modular monolith recommended as proposed ADR-001; Node/Fastify are candidates |
| Persistent Local State | Hold durable local workflow, actions, events/references and configuration needed for recovery | No engine/schema selected; M04.3 |
| Local Artifact Store | Hold only retained artifacts that cannot be represented as safe references/summaries | Path, encryption, quotas, retention and cleanup unselected; M04.3/6 |
| CLI client | Optional command-entry surface; should call same application use cases, not run an independent coordinator | Not required or finalized; M04.5 |
| MCP adapter/client | Optional provider protocol surface; must pass through same authorization/application boundary | Not finalized; M04.5 |
| Agent/Git child process | Execute selected external tools with controlled working directory, args, environment and monitored lifecycle | Exact process security belongs M04.2/4; child processes do not imply successful isolation |

The browser is not a trusted authority for project state. Local API binding/discovery, authentication, origin/CSRF/DNS rebinding protection and OS-specific service mode are M04.2/5 questions. The dashboard may disconnect without stopping the core. The core/OS stopping does stop polling until restart; resume reconciles before any side effect.

No separate worker container is drawn in the preferred first topology. Add it only if M04.2/4 finds independently supervised worker lifecycle is justified and M04.3 can support safe coordination. No Docker, cloud runtime, remote cache or message broker is assumed.
