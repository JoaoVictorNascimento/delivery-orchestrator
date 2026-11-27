# POC-04B — Token Telemetry Normalization

- **Objective:** Compare provider usage counters on short tasks and define an experimental normalized representation that does not double-count or invent cost.
- **Acceptance criteria:** Capture input, output, cached input, cache write, and reasoning counters where reported; compare turns; preserve raw semantics; represent gaps as null; separate observed from estimated; avoid summing cached or reasoning tokens into input or output; do not invent cost or quota.
- **Environment:** Cursor Agent `2026.11.22-e9042b2` and Codex CLI `0.172.0`, existing subscriptions. Short disposable prompts.
- **Tool versions:** See the environment inventory.
- **Reproduction:** `python3 experiments/technical-feasibility/round2/usage_normalizer.py` is invoked by the local suite. Real counters are in `experiments/technical-feasibility/round2/sanitized_provider_observations.json`.
- **Sanitized evidence:**

| Source | Input | Cached or cache-read | Cache write | Output | Reasoning |
|---|---:|---:|---:|---:|---:|
| Codex write turn | 53294 | 45440 | 0 | 143 | 0 |
| Codex resume turn | 71491 | 63232 | 0 | 150 | 0 |
| Codex reconstructed session | 34353 | 27904 | 0 | 52 | 0 |
| Codex structured review | 71723 | 17536 | 0 | 334 | 0 |
| Codex resume after interrupt | 17762 | 17280 | 0 | 8 | 0 |
| Cursor short result | 5538 (`inputTokens`) | 4736 (`cacheReadTokens`) | 0 (`cacheWriteTokens`) | 50 (`outputTokens`) | 49 (`reasoningTokens`) |

- **Observed results:** Every observed cached-input or cache-read value was lower than the corresponding input value. That is consistent with cache tokens being a subset, but the Codex non-interactive documentation shows the fields without defining inclusion. The normalizer therefore stores both and never adds them. Cursor uses different field names. The mapping to the common names is an explicit, unverified name correspondence.
- Codex resume output was 150 after a prior turn reported 143. That is not the sum of the two outputs, so these `output_tokens` values behave as per-turn counts in this sample. Resume input was larger than the first turn and smaller than the sum of the two input counts. A resumed request can repeat earlier context, so input totals are not summed automatically. No cost, quota, or account total was present.
- **Limitations:** Three Codex turns and one Cursor result are not a provider contract. Official documentation does not define cache inclusion. Cursor thinking text was not used to interpret `reasoningTokens`.
- **Security considerations:** Only numeric counters and field names were retained.
- **Remaining risks:** A dashboard that sums per-turn input will double-count resumed context. A dashboard that adds cache or reasoning counters will over-count.
- **Architectural implications:** Store raw provider fields, a nullable normalized view, provider, model, session label, and execution id. Mark values observed or estimated. Leave billable input and cost null until a provider defines them. Aggregate output only for rows explicitly marked per-turn. Do not aggregate input, cache, or reasoning across turns in this experiment.
- **Classification:** **PARTIAL**. The representation and the no-double-count rule are tested. Cache-inclusion semantics remain unverified by provider documentation.
