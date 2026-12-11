# M04.2 Security & Process Isolation Readiness

**Assessment:** M04.1 accepted; M04.2 is ready for separate scope authorization.
**Status:** M04.2 is not authorized or started. Acceptance of M04.1 did not authorize M04.2; it requires a separate scope authorization.
**Scope:** Security threat model, repository/credential/process boundaries and verification strategy; no implementation authorized by this readiness note.

## Inputs available from M04.1

- Accepted M03 domain invariants and Q01/Q02/Q03/Q07/Q08/Q13/Q19/Q20 decisions.
- Proposed modular monolith and module/dependency map, ADR-001 to ADR-008 accepted on 2026-12-11.
- Process option comparison and recommendation, conditional on successful M04.2/4 controls.
- Risks R-01 to R-09, R-12, R-16 and R-17 are security/process critical/high; [risk register](ARCHITECTURE_RISKS.md).
- Fitness functions FF-05/06/08/10/12/14/16/18 define later verification categories.

## Required investigation once authorized

1. Threat-model local users/processes, browsers, IDE/agent providers, repository tools, GitLab host, IPC, local storage, credentials, artifacts and untrusted external text.
2. Map every mutation path (filesystem, Git CLI/API, GitLab API/CLI/MCP, process shell) to an authoritative operation authorization boundary; include effective remote and content/revision identity.
3. Compare macOS, Windows and Linux controls for canonical root, symlinks, worktrees/common dir, child process trees, environment/home isolation, signals, permissions and graceful shutdown.
4. Design credential references and minimize what a child can read; separate API tokens, SSH credentials, MCP credentials and agent logins. Never copy secrets into domain facts or repository artifacts.
5. Specify local HTTP exposure controls and safe browser/IDE/MCP client origins; no wildcard network bind by default.
6. Define response states for unsafe/missing controls: fail closed, preserve lease/effect state, surface actionable diagnosis, manual route only when product policy allows.
7. Produce adversarial synthetic verification matrix and map claims to integration/security tests in M05/M07. Do not claim controls mitigate until tests run on each declared platform.
8. Record consequential choices as proposed ADRs; ask the owner only after concrete threat model, options, effects and test evidence are ready.

## Blocking concerns

The wrong-working-directory incident demonstrates prompt-only safeguards are insufficient. M02.1 also observed CLI login files readable by child processes and provider sandbox flags that are not a demonstrated product isolation boundary. One-writer advisory leases cannot stop unmanaged processes. These are not solved by M04.1's modular monolith recommendation, Fastify, Node, workspace packaging or a domain authorization rule.

## Entry criteria

- Separate product-owner authorization for M04.2 scope.
- Review of M04.1 decisions/risks and explicit owner choices that affect security (process topology, supported OS, provider trust assumptions).
- Agreed threat-model boundary and synthetic test repository/credential fixtures, without corporate source material or real credentials.
- Security reviewer/owner identified; independent review required before any claim of accepted threat model.

## Out of scope for this readiness assessment

No OS sandbox, credential manager, process supervisor, IPC protocol, application daemon, firewall setting, API implementation, or production dependency has been selected or changed. No credentials were read and no external integration operations were performed in M04.1.
