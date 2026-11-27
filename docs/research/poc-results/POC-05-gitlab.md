# POC-05 — GitLab Integration

- **Objective / hypothesis:** Available GitLab mechanisms can read project, branch, MR, discussion, approval and head-SHA data with least privilege.
- **Environment / preconditions:** `glab` absent; no GitLab MCP tool available. One Git remote exists, but it was not accessed. No authorized isolated GitLab test project was supplied.
- **Procedure / sanitized command:** Check `command -v glab`; inspect currently available integration tool names. No API/MCP calls made.
- **Observed result:** No locally available GitLab CLI or MCP connector was found. Official REST API documentation covers merge request resources; environment access, permission scopes and field availability are unverified.
- **Evidence:** [Environment inventory](../ENVIRONMENT_INVENTORY.md); [GitLab Merge Requests API](https://docs.gitlab.com/api/merge_requests/).
- **Limitations / failures:** Projects, branches, discussions/resolution, approvals, mergeability and latest SHA not read. No credentials inspected; no external source was touched.
- **Alternatives:** Compare narrowly scoped REST read-only access, user-installed `glab`, and a configured GitLab MCP integration in an explicitly authorized test project.
- **Security / privacy:** Use least-privilege read scope, sanitized fixtures, and never commit private MR metadata, comments, logs or credentials.
- **Architecture impact:** GitLab adapter should expose granular capabilities and field-level unavailable/stale status; transport is not selected.
- **Reproduction:** Provide/authorize an isolated GitLab project and read-only credentials, then request project/MR/discussion/approval/head-SHA fields without writes.
- **Classification:** **BLOCKED** — integration and authorized test project unavailable.
