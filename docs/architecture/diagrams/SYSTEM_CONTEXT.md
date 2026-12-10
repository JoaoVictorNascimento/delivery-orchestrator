# C4 Level 1 — System Context

**Status:** Preliminary M04.1 proposal. External operation capability is subject to per-host/project permission checks.

```mermaid
flowchart LR
  Dev[Person: Developer]
  IDE[External system: Existing IDE / coding-agent host\nCursor or Codex client]
  DO[System: Delivery Orchestrator\nLocal-first supervised delivery workflow]
  Repo[External system: Local project repository\nGit working copy and remote refs]
  Agent[External system: AI coding provider / CLI\nProvider execution and session lifecycle]
  GL[External system: GitLab host\nProjects, MRs, discussions, approvals, mergeability]
  Reviewer[External system: Automated reviewer\nWhere independently configured]
  CI[External system: CI/CD environment\nPipelines, jobs, traces and status]

  Dev -->|Starts, reviews evidence, makes required decisions| DO
  Dev -->|Continues implementation and code inspection| IDE
  IDE -->|May invoke or hand off workflow to| DO
  DO -->|Inspect and authorized local Git operations| Repo
  DO -->|Supervised task request; validated result/capability| Agent
  Agent -->|May read/write only under deterministic controls| Repo
  DO -->|Authorized API observations and explicitly authorized writes| GL
  GL -->|MR/review/approval/discussion/mergeability evidence| DO
  GL -->|Triggers/configures pipelines| CI
  Reviewer -->|Revision-scoped reviewer evidence| GL
  CI -->|Pipeline/job results and traces| GL
  DO -->|Observes current revision-scoped status| CI
```

## Boundary and relationships

- Delivery Orchestrator owns local orchestration state, project configuration references, decision/readiness logic and safe local read models. Git/GitLab/AI provider state remains external evidence.
- Developer provides original implementation and makes explicit target/function/exception/learning decisions. Existing IDE, editor and code-review workflow remain first-class external systems.
- Local repository is user-owned and can change outside the application. Application must validate identity and current state before every managed mutation.
- Agent provider may receive code/context as configured by the user; local-first does not mean provider data never leaves the machine. Data handling requires explicit capability and provider policy.
- GitLab is first delivery host. CI and automated reviewer can be GitLab-integrated or separate, but the architecture does not assume every host/plan provides the same fields or controls.
- No actor/system in this view authorizes automatic merge or deployment. The workflow stops at MergeReady and Completed as defined by M03.

## Evidence limits

M02.1 observed selected Cursor/Codex CLI versions and one private personal GitLab.com test project. Corporate host, generalized reviewer behavior and provider parity are not established. This picture is a logical context, not a production integration diagram.
