# Round 3 Laboratory Experiments

This folder contains only sanitized reusable utilities and reports. The TypeScript lab application and its Git clone are kept in a separate directory outside the Delivery Orchestrator repository. The private GitLab project allowlist (host, project ID/path, and URLs) is stored only in an ignored local manifest and must never be copied into public reports.

All remote actions require an explicit `gitlab.com` host and exact lab-project match. Do not use default GitLab host context, the GitLab MCP connector, the product repository's remote, or broad credentials inside CI. Never merge or force push.
