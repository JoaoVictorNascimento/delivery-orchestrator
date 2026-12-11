# Process Topology

**Status:** High-level alternatives and recommendation; final topology and IPC are deferred.  
**Dependencies:** M04.2 Security & Process Isolation, M04.4 Workflow Engine & Recovery, M04.5 Integration & Communication Architecture.

## Terms

This document distinguishes code modules, deployment/installable units, OS processes, protocols and communication patterns. A C4 container is an independently executable/deployable unit or data store from the software architecture perspective; it is not necessarily a Docker/container runtime image. Eight M03 contexts remain logical modules, not processes.

## Proposed initial runtime role assignment

| Capability | Provisional runtime place | Lifecycle / failure boundary | Later investigation |
|---|---|---|---|
| Application use cases, domain modules, local API and read-model coordination | One local application-core process | Starts with explicit user action/launch; owns application orchestration while alive; clean shutdown marks in-flight work for recovery | M04.2 host/security; M04.3 state; M04.4 restore; M04.5 HTTP/API |
| Dashboard UI | Browser client, static assets served/opened locally | May open/close/reconnect independently; never owns workflow state or continues execution | M04.5 transport; M06 frontend |
| Persistent local state | Local data store (engine/storage path unselected) | Survives app/dashboard/IDE closure; recovery-critical records need clear transaction semantics | M04.3 |
| Artifacts and larger safe outputs | Local artifact storage candidate, logically separate from UI and workflow authority | Retention, encryption, cleanup and content references unselected | M04.3 and M04.6 |
| Cursor/Codex execution | Short-lived or supervised long-running child process, initiated by Agent Execution adapter | Must observe result, child/process group lifetime and cancellation; parent crash may orphan child, so containment/reconciliation required | M04.2/4/5 |
| Git and optional GitLab CLI | Short-lived subprocess with controlled args, working directory, environment and read/write authorization | Parent records operation intent/outcome; command exit alone is not remote confirmation | M04.2/4/5 |
| GitLab REST/CI observation | Outbound adapter calls from core process, subject to capability and rate limits | Network/remote outages do not stop local app; evidence moves to unavailable/stale and must re-evaluate before writes/readiness | M04.5 |
| Human/CI wait and monitor loop | Durable workflow state plus local app polling/background scheduler while process is running | No AI process remains alive during wait. Monitoring pauses if app or OS stops; restart resumes after reconciliation | M04.3/4 |
| CLI entry point | Not a separate process topology decision yet; may become client or command entry wrapper | Multiple clients must share one authoritative local state; no concurrent second coordinator | M04.5 |
| MCP endpoint | Not selected; local stdio child server and shared local HTTP boundary are both candidates | Must not duplicate workflow state or bypass application authorization | M04.5 |
| GitLab CLI | Optional adapter fallback only | It may use a distinct auth context from REST/SSH; never assume identical capability | M04.5 |
| Dashboard dev server | Development-only process, not a production container | May proxy to core during local development; no effect authority | M06 |

### Operational behavior under interruption

| Condition | Expected behavior |
|---|---|
| Browser dashboard closes | Core may keep monitoring and executing supervised work while running. On reopen, fetch authoritative state and reconcile missing notifications. |
| IDE/editor closes | Existing child agent may stop, continue, or be lost depending on provider; core marks interruption/unknown and recovers from workflow state, not provider session alone. |
| Agent child exits | Capture structured result/exit/process state. Do not release write ownership until relevant child writers are terminated or reconciled. |
| Internet or GitLab unavailable | Local project inspection/allowed checks may continue; remote evidence becomes unavailable/stale; no MergeReady or blind retry from stale observation. |
| Core process stops | No background polling/execution is promised while down. Persist checkpoint/operation intent; on restart reconcile external and process state before advancing. |
| OS restarts | Same as core stop, plus OS-specific process/credential/state recovery; startup must not blindly resume side effects. |
| User requests shutdown | Stop accepting new work, signal children, wait for safe exit within policy, persist remaining uncertainty and exit without claiming external effects were canceled. Exact timeout/escalation belongs to M04.2/4. |

## Topology alternatives

| Option | Description | Benefits | Costs and failure modes | M04.1 assessment |
|---|---|---|---|---|
| 1. One local application process with supervised child processes | Core hosts modules, API, state access and monitor; UI is browser; agents/Git are child processes. | Few moving parts; one application authority; simple local discovery/startup; no service broker; child processes isolate provider/tool crash. | Core restart stops monitoring; child-process containment and orphan recovery are difficult; one process shares memory/failure domain. Local process separation alone is not a security sandbox. | **Preferred initial topology hypothesis.** Must be made safe by M04.2/4 before writes. |
| 2. Application plus dedicated background worker process | UI/API process and separate worker share durable state/work ownership. | Worker lifecycle independent of dashboard/API; clearer long-running job supervision and resource control. | Requires inter-process locking/leases, transaction semantics, versioned coordination, two-process upgrade/shutdown and duplicate work protection. Could duplicate authority if both mutate workflow state. | Revisit if core responsiveness/lifecycle or security needs justify; M04.3/4 decision. |
| 3. Application daemon with CLI and MCP clients | Long-lived local service owns state/work; CLI, dashboard and MCP are clients. | Central single authority; editor/client can close without losing monitor; multiple clients share state. | Service install/autostart/upgrade/permissions/logging adds OS-specific operations; local discovery and authentication/security boundary; daemon still stops when OS stops. | Plausible later distribution mode; daemon is not required for first release until user value/security reviewed. |
| 4. Independent application and MCP processes sharing local boundary | Core app exposes local API; MCP runs separately as protocol/client adapter and forwards authenticated calls. | Editor-specific MCP lifecycle can restart independently; the core can remain protocol-agnostic. | IPC/auth discovery, concurrent starts, ownership, compatibility and port contention; local HTTP is an attack surface; two applications need lifecycle/recovery semantics. | Do not implement before M04.5 identifies client requirements and M04.2 threat model. |

No selection of REST, socket, named pipe, stdio, port discovery, loopback authentication or parent/child process-group mechanism is made here. These are inputs to later investigations.

## Recommendation

Carry Option 1 as the least-complex initial topology hypothesis: one local core as the only coordinator, UI as a reconnectable client, and provider/Git tools as explicitly supervised children. Local application and integration availability are different: the core can inspect local state while GitLab is offline, but cannot complete a required remote gate. If the user closes the dashboard, work may continue only while the core remains alive and policy allows; if the core/OS stops, monitoring stops and resumes after reconciliation.

This recommendation is conditional. It **does not claim** that child process groups are fully contained, that provider commands respect workspace scope, that OS restart kills every descendant, that credential files are isolated, or that the local server is secure. M04.2 must define and verify deterministic command, path, remote, credential and process boundaries before any implementation can be considered safe. M04.4 must define persistence/recovery behavior; M04.5 must choose IPC and entry points.

## Process lifecycle questions for later M04

- Startup: explicit launch now vs login item/service later; application discovery and single-instance rules.
- Shutdown: graceful stop, child termination, timeout/escalation, retained unknown operation and lease state.
- Crash: orphan detection and ability to identify/reconcile child writers after the parent dies.
- Multiple clients: one source of state and command idempotency when CLI, MCP and browser submit simultaneously.
- Upgrade: no in-flight workflow/schema incompatibility; backup and recovery requirement belongs to M04.3.
- Resource limits: bounded concurrency for provider executions/CI pollers; no quantitative ceiling measured.
- Dashboard disconnect/editor closure: independent of workflow durability and provider session continuation.

See [process topology diagram](diagrams/CONTAINER_DIAGRAM.md) and [risks R-02, R-03, R-05, R-06, R-08, R-09](ARCHITECTURE_RISKS.md).
