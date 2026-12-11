# POC-12 — Project Knowledge Isolation

- **Objective / hypothesis:** Learning candidates can be project-scoped, tied to evidence, gated by human approval, versioned, deduplicated and retrieved without cross-project leakage.
- **Environment / preconditions:** Python standard library; two synthetic project fixtures in a temporary JSON store.
- **Procedure / sanitized command:** `python3 experiments/technical-feasibility/knowledge/poc12_knowledge_isolation.py`; attempt cross-project activation, activate only an evidence-backed approved candidate, retrieve each project and attempt duplicate candidate insertion.
- **Observed result:** Exit code 0. Cross-project activation and candidate-without-approved-state activation were rejected; after the fixture's approval state was synthetically set, project-A candidate advanced version and only appeared in project-A retrieval; duplicate candidate ID was rejected. No real human gateway or actor identity was exercised.
- **Evidence:** Reproducible script and successful output.
- **Limitations / failures:** No application database, concurrent access, crash recovery, rollback, malicious prompt/comment, policy injection or encryption tested. This is a synthetic application check, not a security proof.
- **Alternatives:** Add project scope as a mandatory key at persistence and retrieval layers; keep candidate/approved rule states and evidence/version audit separate; validate untrusted text as data.
- **Security / privacy:** Fixtures are synthetic. External reviewer comments and generated content must not gain authority to override project instructions or authorization boundaries.
- **Architecture impact:** Knowledge repository APIs should require project scope; activation must be explicit and idempotent, with provenance and rollback.
- **Reproduction:** `python3 experiments/technical-feasibility/knowledge/poc12_knowledge_isolation.py`.
- **Classification:** **PARTIAL** — scope/approval/version/evidence/dedup checks validated; interruption and adversarial isolation cases remain open.
