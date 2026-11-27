# POC-01 — Cursor Programmatic Execution

- **Objective / hypothesis:** Cursor Agent CLI can run a bounded, non-interactive task with structured output in a selected working directory using the installed subscription.
- **Environment / preconditions:** macOS 26.5.2 arm64; shell PATH inspected on 2026-11-25. No Cursor CLI found. No authentication check or installation performed.
- **Procedure / sanitized command:** `command -v cursor-agent agent cursor`; no invocation because all were absent.
- **Observed result:** CLI unavailable in this shell. Official Cursor documentation describes print mode, JSON/stream JSON output, explicit workspace selection, exit status and resumable sessions. Documentation is not local execution evidence.
- **Evidence:** [Environment inventory](../ENVIRONMENT_INVENTORY.md); [Cursor CLI docs](https://cursor.com/docs/cli/using); [Cursor output formats](https://prod.cursor.com/docs/cli/reference/output-format).
- **Limitations / failures:** No version, auth source, subscription compatibility, JSON schema, exit code, execution behavior or failure behavior could be observed. CLI install/auth is required for the real test.
- **Alternatives:** Use a documented Cursor CLI in a disposable repository once available; otherwise keep Cursor execution unavailable and expose a manual/external continuation path.
- **Security / privacy:** No credentials or project files were read. The future CLI test must use synthetic input, no `--force`, and strict output sanitization.
- **Architecture impact:** Cursor adapter must be capability-detected; do not advertise CLI execution from documentation alone.
- **Reproduction:** Run `command -v cursor-agent agent cursor`, then version/help and a synthetic task in a disposable repository after local installation and authentication.
- **Classification:** **BLOCKED** — required executable absent.
