# POC-03 — Agent Execution Telemetry

- **Objective / hypothesis:** Provider interfaces expose structured lifecycle and tool events that can be correlated with an Orchestrator execution without collecting private reasoning.
- **Environment / preconditions:** Codex CLI `0.169.0-alpha.11.1`; same isolated synthetic invocation as POC-02. Cursor CLI absent.
- **Procedure / sanitized command:** Inspect only JSONL event `type` fields from POC-02; compare provider documentation for event and hook scope.
- **Observed result:** Local Codex run emitted thread/turn lifecycle and item completion events. No actual tool invocation was included, so command/file/subagent/error event coverage was not established. Cursor docs describe JSON hooks for Agent Chat; CLI hook coverage is not established by reviewed docs.
- **Evidence:** POC-02 sanitized event counts; [Codex App Server](https://developers.openai.com/codex/app-server); [Cursor Hooks](https://cursor.com/docs/hooks); [Cursor CLI](https://cursor.com/docs/cli/using).
- **Limitations / failures:** No per-tool/tool-result, file operation, failure, subagent or editor-session event was observed. No hidden reasoning or transcript was captured.
- **Alternatives:** Persist Orchestrator-owned start/end/exit spans and optionally enrich with documented provider events; mark unobserved fields unavailable.
- **Security / privacy:** Hook payloads and transcripts can contain user prompts, code and sensitive tool data. Exclude reasoning/transcript content by default; allowlist fields and redact paths/payloads.
- **Architecture impact:** Normalize provider lifecycle events while retaining raw provider event type and event IDs only when safe; telemetry coverage must be explicit.
- **Reproduction:** Repeat POC-02 with a synthetic local task that makes one harmless file change and inspect only event names and schema keys, in a disposable repository.
- **Classification:** **PARTIAL** — lifecycle event presence observed; broad telemetry coverage not validated.
