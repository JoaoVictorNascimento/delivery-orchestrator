# ADR-004: One Local Coordinator with Supervised Tool Children

- Status: **ACCEPTED** by the product owner on 2026-12-11 — conditional: repository writes and provider execution wait for the M04.2/M04.4 safety and recovery findings
- Date: 2026-11-27
- Decision owners: Product owner; security owner; architecture owner

## Context

The product waits on human/CI events, supports multiple local deliveries, launches long-running provider tools and must recover when an editor, agent, application or OS stops. Local-first rules out a required cloud worker. M02.1 showed selected CLI execution but did not prove child process containment or full recovery.

## Decision drivers and constraints

AD-01/02/04/05/06/07/09/13; app waiting cannot require an agent; monitoring while application/OS stopped is not promised; safe writer lifetime and external reconciliation are mandatory.

## Alternatives considered

1. One local application process with supervised agent/Git child processes.
2. Application/API process plus dedicated local worker sharing durable state.
3. Installed daemon/service with browser, CLI and MCP clients.
4. Independent core and MCP processes with shared local boundary.

## Decision

Recommend **Option 1 as the least-complex initial topology hypothesis**: one local core coordinates M03 modules and state while running; browser/dashboard is a reconnectable client; agent/Git tools run as externally supervised child processes. Do not start a separate worker or install a daemon in M04.1. The application process is the sole coordinator; no second client may become an independent workflow authority.

This recommendation is explicitly conditional. Do not implement repository writes or provider execution based on this ADR until M04.2 establishes deterministic process/credential/repository authorization and M04.4 establishes child lifecycle, persistence and recovery requirements. No IPC mechanism or process-tree termination method is selected.

## Consequences and trade-offs

### Positive consequences

- Simpler local installation, lifecycle and single coordinator ownership.
- Dashboard and IDE closure are distinct from workflow state; core may continue while alive.
- Child processes can fail independently from the core and are observable at OS boundary.

### Negative consequences

- Core exit stops polling/monitoring until app restart; no background monitoring promise while down.
- Parent crash can orphan descendants; process groups, lease reconciliation and restart need OS-specific design.
- Multiple clients need a single authorized command boundary and local endpoint protection.

### Risks

This topology alone does not sandbox a CLI, restrict home credential files, prevent unmanaged shell Git, or prove child termination. Treat all of those as critical open risks, not mitigated properties.

## Validation evidence

M02.1 recorded Cursor/Codex invocation, interruption/resume behavior for selected versions and synthetic workflow checkpoints. It explicitly reports child processes may access CLI login files, provider sandboxes are unverified, and full process-tree termination is unknown. No production daemon/worker was tested.

## Follow-up and supersession

M04.2 must establish OS boundary, local endpoint, credential flow and descendant containment. M04.4 must specify child lifecycle, durable work, startup/shutdown, recovery and worker decision. M04.5 decides CLI/MCP/client topology and IPC. Revisit if core responsiveness, app-closed monitoring, fault isolation, or security requires independent worker/service.

## Related decisions

[ADR-001](ADR-001-modular-monolith.md), [ADR-005](ADR-005-typescript-node-runtime.md), [ADR-008](ADR-008-communication-principles.md).
