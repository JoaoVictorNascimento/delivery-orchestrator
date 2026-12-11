# M02.1 Round 2 Summary

**Date:** 2026-11-26. **Review type:** self-review by the implementing session. No separate reviewing agent was run.

## What changed since Round 1

The product owner reported that Cursor Agent CLI, standalone Codex, and GitLab CLI were installed and authenticated. This round reproduced those tools. It did not treat the report as the experimental result. One difference appeared: the GitLab token metadata includes `read_repository` as well as `read_api` and `read_user`.

Cursor and Codex both completed disposable non-interactive work, exposed session ids, and resumed after later calls. Owned processes were interrupted with SIGTERM and, for Codex, the same session resumed. Usage counters were captured for several turns. Cached values were lower than input values and were not added to them.

GitLab project data was not read. The CLI can call version and user endpoints. The MCP user endpoint returned 403. SSH remains the configured Git transport. No push was attempted.

Local experiments added ownership by Git common directory, commit-tree approval, checkpoint recovery, a fake remote, loopback REST/SSE/MCP, dummy credential handling, a generic review skill, and delivery-skill stand-ins. The synthetic delivery scenario linked those mechanisms and interrupted one correction stage. It did not publish to GitLab.

## Classifications

PASS: POC-01B, POC-02B CLI, POC-03B, POC-08B, POC-10B, POC-11B, POC-12B, POC-13, POC-14, POC-15.

PARTIAL: POC-04B, POC-05B, POC-06B, POC-07B, POC-09B, POC-09C.

BLOCKED inside the partial GitLab POCs: project, pipeline, and reviewer reads.

NOT_TESTED: App Server runtime, SDK runtime, corporate Finding skill, GitLab writes.

FAIL: none.

## Execution shape

Provider calls were serialized. The local suite ran as one process. Parallel agent execution was not used and is not claimed. Existing design, product, and prototype changes were left untouched. No commit or push was created.

## Self-review checks

- Research files were searched for the corporate host and account identifiers used during discovery. The committed reports use redacted descriptions.
- Sanitized observations store event types, exit codes, and counters, not prompts, thinking text, or session ids.
- `run_local_suite.py` completed with zero failures before the report was written. Round 1 local scripts were rerun in the same pass.
- Temporary repositories and the disposable keychain were removed by the tests. Provider logins and user configuration were not edited.
- Success claims for GitLab publication and the corporate reviewer are not made.

## Product-owner decision

Round 2 is ready for review. Acceptance of M02.1 and permission to start M03 are recorded separately in [M03 readiness](M03_READINESS_ASSESSMENT.md).
