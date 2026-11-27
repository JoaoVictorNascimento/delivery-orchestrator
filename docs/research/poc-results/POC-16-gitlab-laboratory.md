# POC-16 — GitLab Laboratory Provisioning

- **Objective:** Provision an isolated, private personal GitLab.com project and a separate synthetic application workspace.
- **Environment:** GitLab CLI 1.133.0; explicit `--hostname gitlab.com`; Node.js 22.17.1; pnpm 11.12.0. No GitLab MCP was used.
- **Procedure:** Confirmed personal identity and name availability by explicit-host API reads; created the requested private project with `main` as default; verified project ID/path, personal namespace ownership, visibility, description, and Git URLs; cloned to a new directory outside the product repository. Credentials were supplied through `glab auth git-credential`; no credential was embedded in URLs or committed.
- **Evidence:** Exact private project tuple and remote guard are in the mode-0600 local manifest. The separate app directory contains only synthetic order data and code. HTTPS clone and `git ls-remote` succeeded. SSH was not usable because host key verification failed; no SSH trust settings were changed.
- **Classification:** **PASS** for private project provisioning and isolated clone.
- **Limitations:** This establishes access only for the personal GitLab.com lab. It says nothing about corporate GitLab.
