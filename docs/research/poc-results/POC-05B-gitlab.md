# POC-05B — Read-only GitLab Integration

- **Objective:** Compare GitLab CLI, REST, and MCP using the authenticated read-only session, without selecting a corporate project.
- **Acceptance criteria:** Validate the environment before any project read. Inspect project, branch, MR, discussion, approval, and status fields only after the product owner names a project and MR. Record permissions and transport limits.
- **Environment:** `glab 1.133.0` authenticated to the corporate instance. GitLab MCP is present in this agent session. No project or MR was named in the task.
- **Tool versions:** `glab 1.133.0`.
- **Reproduction:** `experiments/technical-feasibility/round2/gitlab_env.py` calls `version`, `user`, and `personal_access_tokens/self`. It does not call project, repository, or merge-request endpoints. The MCP `whoami` call was a single `GET /user`.
- **Sanitized evidence:** Version and user requests exited 0. Token scopes observed were `read_api`, `read_user`, and `read_repository`. The product-owner report listed the first two only. API transport is HTTPS. Git transport is SSH. MCP `GET /user` returned 403, so the MCP session is not currently equivalent to the CLI session. No project payload was stored. Rate limits were not provoked and pagination was not observed.
- **Observed results:** CLI-authenticated REST reads of instance version and the current user work. Project metadata, branches, protected branches, MRs, discussions, approvals, and commit statuses were not read because no project and MR were authorized. MCP is available in the tool catalog but failed the user-read check.
- **Limitations:** `read_repository` could permit file reads. This round did not exercise that scope. SSH Git credentials were not tested and must be assumed capable of more than the API token until proven otherwise. This round does not prove that by attempting a push.
- **Security considerations:** Host, user, token identifiers, and response bodies were not written to the repository. No write endpoint was called.
- **Remaining risks:** An adapter that uses whichever GitLab credential is present could mix a read-only token with an SSH key that can push. MCP and CLI credentials must be detected separately.
- **Architectural implications:** A viable first read path is `glab` or REST with the CLI credential, scoped to an explicitly authorized project. MCP is not viable until its credential can perform the same read. Field availability stays unknown until an authorized MR is inspected. The adapter should expose per-field unavailable status.
- **Classification:** **PARTIAL**. Environment and credential boundaries are reproduced. Project and MR integration remains **BLOCKED** pending authorization.
