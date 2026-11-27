# POC-04 — Token Usage Telemetry

- **Objective / hypothesis:** Existing provider execution can return per-turn token counters without a separate API subscription, and the counters can be preserved without double counting.
- **Environment / preconditions:** Codex CLI `0.169.0-alpha.11.1`; one read-only synthetic task in an ephemeral disposable repository. Cursor CLI absent.
- **Procedure / sanitized command:** Inspect scalar `usage` values only from the terminal Codex JSONL event; do not retain prompt, response, thread ID or raw logs.
- **Observed result:** One `turn.completed` reported `input_tokens=16798`, `cached_input_tokens=0`, `cache_write_input_tokens=0`, `output_tokens=7`, `reasoning_output_tokens=0`. No cost or explicit total counter was present in the observed object. One turn cannot establish cumulative/incremental semantics or retry deduplication.
- **Evidence:** Sanitized POC-02 event parse; [Codex non-interactive mode](https://developers.openai.com/codex/non-interactive-mode); [Codex App Server](https://developers.openai.com/codex/app-server).
- **Limitations / failures:** Only one provider and one turn; auth source and subscription compatibility unknown; no cached nonzero usage, retry, resume, multi-turn or cross-session attribution tested. Cache counters must not be added to input until provider semantics are established. Reported reasoning token count is numeric telemetry only; do not capture reasoning content.
- **Alternatives:** Store nullable provider-reported fields with raw provider semantics and execution/turn identity; deduplicate cumulative updates by provider event ID or sequence; estimated cost remains separately labeled.
- **Security / privacy:** Counters are lower sensitivity than prompts but still usage metadata. No user identity, raw event or prompt is persisted.
- **Architecture impact:** Token normalizer must represent missing values as unavailable, preserve raw fields, and distinguish provider-reported from estimated usage. Do not infer spend/quota.
- **Reproduction:** Run one isolated `codex exec --json` task and parse only known numeric fields from `turn.completed`; repeat separate controlled turns to determine aggregation semantics.
- **Classification:** **PARTIAL** — real counters observed for one Codex turn; subscription and aggregation semantics unresolved.
