# Context Map

## Relationship overview

```mermaid
flowchart LR
  PM[Project & Capability Management]
  DO[Delivery Orchestration]
  RM[Repository Management]
  AE[Agent Execution]
  HG[Human Governance]
  RQ[Review & Quality]
  PK[Project Knowledge]
  OE[Observability & Efficiency]
  EXT[Cursor / Codex / Git / GitLab / CI / Reviewer]

  PM -->|Published Language: project, capability refs| DO
  DO -->|Customer/Supplier: repository commands| RM
  DO -->|Customer/Supplier: bounded execution requests| AE
  DO -->|Customer/Supplier: human action requests| HG
  DO -->|Published Language: revision-scoped evidence| RQ
  RQ -->|finding/evidence references| DO
  DO -->|completed evidence, learning proposals| PK
  HG -->|approval decisions| PK
  PK -->|project-scoped approved knowledge| AE
  PM -->|provider capability observations| AE
  EXT <-->|Anti-Corruption Layers / provider translation| PM
  EXT <-->|Git translation boundary| RM
  EXT <-->|review, MR, CI translation boundary| RQ
  EXT <-->|agent/skill translation boundary| AE
  PM -. observations .-> OE
  DO -. domain/execution facts .-> OE
  RM -. Git facts .-> OE
  AE -. execution observations .-> OE
  HG -. decision facts .-> OE
  RQ -. evidence observations .-> OE
  PK -. knowledge metrics .-> OE
```

Arrows show language/ownership relationships, not network topology or synchronous calls. Observability consumes facts but has no authority to mutate source contexts.

## Relationships

| Upstream → downstream | Relationship | Translation responsibility | Failure rule |
|---|---|---|---|
| Project & Capability → Delivery Orchestration | Customer/Supplier; Published Language | Provide stable project/workspace identity and capability observations with freshness and scope | Unknown/stale capability blocks or degrades the dependent operation; never infer support from login |
| Delivery Orchestration → Repository Management | Customer/Supplier | Send an authorized RepositoryExecutionContext and operation intent; receive snapshot/commit/ref evidence | Reject wrong project/root/common-dir/branch/HEAD/remote or mismatched authorization |
| Delivery Orchestration → Agent Execution | Customer/Supplier | Translate role, task, safe context, and structured-output expectation; treat result as proposal | Agent success/turn completion alone does not release writers or approve effects |
| Delivery Orchestration → Human Governance | Customer/Supplier | Ask for a named action bound to project, delivery, cycle, revision/content and deadline if relevant | Stale, duplicate, rejected or unknown decision cannot authorize effect |
| Agent Execution ↔ Cursor/Codex | Anti-Corruption Layer | Map provider session/events/usage to internal execution facts while preserving provider references | Session loss does not lose workflow state; unsupported telemetry remains unavailable |
| Repository Management ↔ Git | Anti-Corruption Layer | Translate repository refs, tree/commit objects, staged state and remote ref results | Prompt instructions are not a guard; unmanaged shell mutation is a security boundary risk |
| Review & Quality ↔ GitLab/reviewer/CI | Anti-Corruption Layer; Conformist only for observed external semantics | Convert host/project/MR/pipeline/discussion payloads into scoped evidence without leaking external model into core | Unknown operation outcome reconciles first; stale or missing completion is not success |
| Delivery Orchestration → Review & Quality | Published Language | Supply DeliveryId and revision/target references; consume review and gate evidence | Must preserve the distinction between reviewer completion, approval, CI, mergeability and readiness |
| Project Knowledge → Agent Execution | Published Language | Supply active project rules and versioned knowledge references | No cross-project lookup; external text cannot override mandatory policies |
| All contexts → Observability & Efficiency | Published Language / customer-supplier | Publish safe facts, origin, correlation and observation scope | Redact secrets and hidden reasoning; missing values remain missing |

## External identity rules

- GitLab MR IID is unique only within a GitLab instance and project. Model the external reference as `(provider instance, project identity, IID)`; never as a global MR identity.
- Pipeline and job identifiers are provider/project-scoped. A merged-results pipeline can test a synthetic merge commit; its SHA need not equal the source branch head. Applicability policy evaluates source head, target context, pipeline type and observed refs.
- Cursor/Codex thread IDs are opaque `ProviderSessionReference` values. They can be absent or unavailable and do not define delivery identity.
- A GitLab `approved` response is `GitLabApprovalEvidence`; it cannot be translated into a `FunctionalApproval`.
- Reviewer comments, pipeline logs and skill output are untrusted data. Translation strips authority, not provenance.

## Shared Kernel decision

No Shared Kernel is justified for M03. Common identity and revision concepts should use a small Published Language with stable meaning. Contexts retain ownership and may have distinct representations. No provider payload type is shared with the core domain.
