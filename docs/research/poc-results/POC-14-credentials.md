# POC-14 — Credential Handling

- **Objective:** Test credential handling patterns without reading or changing real corporate credentials.
- **Acceptance criteria:** Reuse existing CLI logins rather than copying secrets; filter environment variables; check Keychain availability; store references instead of values; redact dummy secrets; keep secrets out of process arguments; avoid passing credential variables to child processes.
- **Environment:** macOS `security` command. A temporary keychain file, not the login keychain. Dummy secret only.
- **Tool versions:** Python 3.13.5. `security` present.
- **Reproduction:** `experiments/technical-feasibility/round2/credentials.py` through the local suite. Provider probes used `sanitized_subprocess_env`.
- **Sanitized evidence:** Redaction removed the dummy value. An argument containing the dummy was rejected. A child process started with the filtered environment printed `CLEAN`. The disposable keychain stored and then deleted the dummy entry, and the previous user keychain search list was restored. Provider children did not receive token or key variables from the parent environment. Cursor and Codex still used their existing login files through the home directory.
- **Observed results:** CLI session reuse worked for Cursor, Codex, and `glab` without printing tokens. macOS Keychain can hold a referenced secret in a private keychain. Linux and Windows stores were not tested. The GitLab API token is not the only Git credential: SSH is configured for Git operations.
- **Limitations:** Filtering environment variables does not remove secrets that a child can read from the home directory. The test did not inventory those files. Login-keychain prompts were avoided by using a disposable keychain.
- **Security considerations:** Real tokens were not printed, copied, rotated, or placed in Git. The dummy value is not a credential.
- **Remaining risks:** An agent subprocess with the user's home directory can still reach CLI credential stores. SSH keys can outlive a read-only API token. Cross-platform support needs a credential-reference interface rather than Keychain calls in domain code.
- **Architectural implications:** Store a reference such as provider plus account alias. Pass secrets by existing CLI login or an operating-system store. Build child environments explicitly. Treat API token scope and Git SSH as separate capabilities.
- **Classification:** **PASS** for the dummy and disposable-keychain checks. Real credential stores were not exported.
