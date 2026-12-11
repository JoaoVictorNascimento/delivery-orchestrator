# POC-06 — Pipeline Monitoring

- **Objective / hypothesis:** GitLab pipeline and job evidence can be tied to the exact current commit and distinguish successful, stale, failed, canceled, skipped and running work.
- **Environment / preconditions:** No GitLab CLI/MCP or authorized test project; POC-05 blocked.
- **Procedure / sanitized command:** No remote request performed. Review planned fields against official GitLab API references only.
- **Observed result:** No installed-environment pipeline, job, duration, log or retry field was observed. A future evaluator must compare each pipeline SHA to MR head SHA; a successful old-SHA pipeline cannot satisfy readiness.
- **Evidence:** POC-05; [GitLab Pipelines API](https://docs.gitlab.com/api/pipelines/); [GitLab Jobs API](https://docs.gitlab.com/api/jobs/).
- **Limitations / failures:** Status, required/optional job policy, failure detail, log access and retry behavior untested.
- **Alternatives:** REST/CLI/MCP adapters may be compared with read-only access; use `unknown/stale` until current-SHA evidence is reconciled.
- **Security / privacy:** Job logs can contain secrets or corporate source data; never store raw logs in public evidence.
- **Architecture impact:** Gate evaluation should consume immutable `(pipeline_id, commit_sha, job status, observed_at)` evidence and fail closed on mismatch or incomplete job policy.
- **Reproduction:** In an authorized isolated GitLab project, read a known current and outdated pipeline plus jobs; sanitize logs and verify all terminal statuses.
- **Classification:** **BLOCKED** — depends on POC-05 prerequisites.
