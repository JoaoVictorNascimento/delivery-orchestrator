# C4 Level 3 — Preliminary Local Core Component Diagram

**Status:** Conceptual components only. Names represent responsibilities, not classes/packages. M03 is source of logical ownership; code/package split is unaccepted.

```mermaid
flowchart TB
  subgraph Core[Local Application Core — one deployable application proposed]
    Composition[Composition root / lifecycle]
    Http[HTTP / SSE interface adapter\nFastify candidate]
    Cli[MCP / CLI interface adapters\nfuture; protocols TBD]
    App[Application use cases\ncommands, queries, authorization coordination]
    Projection[Read-model / dashboard query component\nrebuildable, stale-aware]
    EventNotify[Internal fact notification\nnot a broker or event store]
    Supervisor[Execution supervisor\nchild lifecycle; M04.2/4 design pending]
    SubprocessPort[Subprocess and repository ports]
    PersistencePort[Persistence and artifact ports\nengine TBD]
    ExtPorts[Provider ports\nGitLab, CI, reviewer, agent capability]

    subgraph Modules[M03 logical business modules]
      DO[Delivery Orchestration]
      RM[Repository Management]
      HG[Human Governance]
      RQ[Review & Quality]
      AE[Agent Execution]
      PK[Project Knowledge]
      PM[Project & Capability Management]
      OE[Observability & Efficiency]
    end

    Adapters[Infrastructure adapters\nHTTP, storage, Git, GitLab, agent, OS]
  end
  Dashboard[Browser dashboard]
  Agent[Cursor / Codex child CLI]
  Git[Git subprocess / local repository]
  GitLab[GitLab / CI / reviewer]
  Disk[(Local data and artifact storage)]

  Composition --> Http
  Composition --> Cli
  Composition --> App
  Composition --> Adapters
  Dashboard --> Http
  Http --> App
  Cli --> App
  App --> DO
  DO -->|published application capabilities| PM
  DO -->|commands / verified facts| RM
  DO -->|requests / decisions| HG
  DO -->|evidence assessment| RQ
  DO -->|bounded execution request| AE
  DO -->|candidate disposition| PK
  AE --> Supervisor
  Supervisor --> SubprocessPort
  RM --> SubprocessPort
  Adapters --> SubprocessPort
  Adapters --> ExtPorts
  Adapters --> PersistencePort
  PersistencePort --> Disk
  ExtPorts --> GitLab
  SubprocessPort --> Agent
  SubprocessPort --> Git
  DO -. safe facts .-> EventNotify
  RM -. safe facts .-> EventNotify
  HG -. safe facts .-> EventNotify
  RQ -. safe facts .-> EventNotify
  AE -. safe facts .-> EventNotify
  PM -. safe facts .-> EventNotify
  PK -. safe facts .-> EventNotify
  EventNotify --> OE
  EventNotify --> Projection
  Projection --> Http
```

## Boundary rules shown

- Inbound adapters call application use cases; the browser does not call module internals.
- Application coordination invokes each M03 owner. Delivery does not access the storage adapter directly.
- Infrastructure adapters implement outbound ports and translate provider/OS/storage behavior. Domain policies do not import those adapters.
- Owner modules publish facts after recording them; projection/observability consume facts but cannot authorize source-context behavior.
- Domain events are not automatically persisted event sourcing, async delivery or an event bus. Durable work and event/outbox semantics remain M04.3/4.
- Supervisor/ports shown are logical responsibilities; process groups, sandbox, credential flow and IPC are unresolved and critical M04.2/5 design work.

Detailed code diagrams and class ownership are deferred until M05 contracts and the implementation source tree exist.
