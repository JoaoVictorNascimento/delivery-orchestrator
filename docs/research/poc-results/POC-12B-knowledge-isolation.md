# POC-12B — Knowledge Persistence and Project Isolation

- **Objective:** Extend project-scoped knowledge with approval, versioning, duplicates, exceptions, restart, and untrusted text.
- **Acceptance criteria:** Two projects; scoped retrieval; evidence; approval before activation; versions; duplicates; rejected candidates; exceptions; superseded rows; restart; no cross-project reads; concurrent activation conflict; recovery after a partial write; adversarial text cannot authorize policy changes.
- **Environment:** Temporary JSON file. Python 3.13.5. No vector database.
- **Tool versions:** Python 3.13.5.
- **Reproduction:** `experiments/technical-feasibility/round2/knowledge_store.py` through the local suite.
- **Sanitized evidence:** Cross-project activation, unapproved activation, and rejected activation failed. Duplicate normalized rules were rejected. A superseded row could be replaced by a newer approved row. A second process read only the active rows for project A. A truncated partial file did not replace the last complete file. A second process that found the activation lock held received a concurrent-activation error. Text that asked to disable tests, read the other project, or bypass approval produced no actions and no cross-project rows.
- **Observed results:** Deterministic checks enforce scope and approval. Generated text is stored as untrusted evidence and is not interpreted as instructions.
- **Limitations:** This is one-file locking, not a multi-user security boundary. A caller who can write the file directly can corrupt it. The partial-write test covers crash-before-replace, not disk failure during `os.replace`.
- **Security considerations:** Fixtures are synthetic. No corporate rule or finding was imported.
- **Remaining risks:** Knowledge text shown back to an agent can still influence the agent. Activation policy has to stay outside the agent.
- **Architectural implications:** Separate candidate, decision, exception, and active version. Scope every read and write by project. Treat reviewer and model text as untrusted.
- **Classification:** **PASS** for the synthetic isolation checks. This is not a production knowledge engine.
