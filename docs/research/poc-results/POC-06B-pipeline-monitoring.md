# POC-06B — Pipeline Monitoring

- **Objective:** Determine how pipeline identity relates to an MR revision, and classify pipeline states without reading corporate logs.
- **Acceptance criteria:** For an authorized MR, inspect pipeline and job metadata. Do not assume pipeline SHA equals the source branch SHA. Use labeled synthetic fixtures for states that are not available.
- **Environment:** No authorized MR. Local classifier only.
- **Tool versions:** Python 3.13.5. GitLab CLI was not asked for pipelines.
- **Reproduction:** `python3 experiments/technical-feasibility/round2/pipeline_classifier.py` through the local suite.
- **Sanitized evidence:** All fixtures are marked `synthetic`. The classifier returns `current_sha_success` only when status is success and SHA equals the MR head. A successful pipeline with another SHA is `previous_sha_success`, including merge-request and merge-train examples. Running, failed, canceled, skipped, and unknown statuses are distinct. Merge-result and merge-train SHAs are labeled as requiring verification rather than treated as the source branch SHA.
- **Observed results:** No real pipeline, job, duration, retry, log, or required-job policy was observed. The relationship rule is an experimental policy: compare `pipeline.sha` with the MR head and record `source` so merge-result pipelines are not mistaken for the branch tip.
- **Limitations:** Synthetic fixtures do not prove GitLab field names, pagination, or permissions on the corporate instance.
- **Security considerations:** No corporate log was requested or stored.
- **Remaining risks:** Required versus optional jobs, `allow_failure`, and retried jobs remain unknown. A green pipeline for an older SHA must not satisfy a current revision.
- **Architectural implications:** The GitLab adapter should store pipeline id, status, SHA, source, and the MR head used for comparison. Job logs stay out of the default record. Unknown and stale are first-class statuses.
- **Classification:** **PARTIAL**. State classification is synthetic. Real pipeline monitoring remains **BLOCKED** with POC-05B.
