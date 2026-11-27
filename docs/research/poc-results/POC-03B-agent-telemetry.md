# POC-03B — Agent Lifecycle and Tool Telemetry

- **Objective:** Compare events actually emitted by Cursor and Codex for file, command, failure, and completion activity.
- **Acceptance criteria:** Observe start and completion, session and turn boundaries, tool use, command status where safe, file changes, errors, model identity, duration, and cancellation. Separate provider events, supervisor observations, and unavailable data. Do not collect hidden reasoning.
- **Environment:** Same disposable runs as POC-01B and POC-02B.
- **Tool versions:** Cursor Agent `2026.11.22-e9042b2`; Codex CLI `0.172.0`.
- **Reproduction:** Inspect only allowlisted event fields from the provider probes. File results were checked by reading the disposable `out.txt` after the process exited.
- **Sanitized evidence:** Codex emitted `thread.started`, `turn.started`, `item.started`, `item.completed` (`agent_message`, `command_execution`), `turn.completed`, `error`, and `turn.failed`. Command items included exit codes 0 and 1 during the successful write. The write run's final file contained the requested text, which is a supervisor observation; a provider `file_change` item was not required for that conclusion. Cursor emitted `system`, `user`, `thinking`, `assistant`, `tool_call`, and `result`. Thinking content was not stored. Cursor `result` included `duration_ms` and `is_error`. Model `Auto` appeared on Cursor system events. Codex turn events in these runs did not include a model name. SIGTERM produced Cursor exit 143 and Codex exit -15. No subagent event was observed.
- **Observed results:** A Codex `error` event followed by `turn.failed` was a failed execution. A stderr notice about stdin, with exit 0 and `turn.completed`, was not a failure. Final status therefore uses lifecycle events plus exit status plus checked files, not the presence of an error-like line.
- **Limitations:** Command strings were not retained. Subagent events were not produced by these tasks. Provider file-change items were not observed in the sampled Codex write.
- **Security considerations:** Reasoning and thinking text were excluded. Event summaries keep types, exit codes, and allowlisted counters only.
- **Remaining risks:** Event schemas can change between CLI versions. An adapter that stores every JSON field would retain prompts and reasoning.
- **Architectural implications:** The telemetry collector should allowlist event kinds, keep provider-specific names, and let the supervisor own process exit, duration, and workspace diffs. `turn.completed` is not process exit.
- **Classification:** **PASS** for distinguishing observed, supervisor-derived, and unavailable telemetry in this version pair.
