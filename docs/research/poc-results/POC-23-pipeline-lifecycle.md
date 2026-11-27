# POC-23 — Pipeline Lifecycle

- **Objective:** Observe actual GitLab pipelines and jobs on the laboratory project.
- **Observed:** A normal push to `main` created a push pipeline bound to the pushed commit; dependency, lint, typecheck, and unit-test jobs all succeeded. An MR push created a `merge_request_event` pipeline associated with the feature branch SHA, with the additional deterministic-review job. Pipeline and job IDs, sources, refs, SHA, status, stage, duration, failure reason, and trace were read through the explicit project API. The MR pipeline failed only in the reviewer job and preserved successful test/typecheck/lint jobs.
- **Classification:** **PARTIAL**. Pipeline discovery, SHA association, job listing, duration, and failure log retrieval passed. Retry, cancellation, artifacts, merged-results pipelines, merge trains, and stale-green gating remain untested.
- **Resource use:** Shared instance runner executed the jobs. Free namespace usage was zero before this run; no purchase, upgrade, or runner configuration change was made.
