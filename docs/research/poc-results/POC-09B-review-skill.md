# POC-09B — Portable Review Skill Integration

- **Objective:** Test a generic review skill that separates procedure, project rules, and project knowledge, without copying a corporate Finding skill.
- **Acceptance criteria:** Discovery and explicit invocation, Cursor and Codex compatibility, injected rules and knowledge, structured output, schema checks, invalid output, evidence, empty results, and accepted exceptions. State clearly if the original skill was not executed.
- **Environment:** Experimental skill at `experiments/technical-feasibility/round2/generic_review/`. Codex CLI `0.172.0` read-only sandbox. Cursor ask mode was invoked on a copy of the skill. The original corporate skill was not opened or executed.
- **Tool versions:** Python 3.13.5 validator. Codex `0.172.0`. Cursor Agent `2026.11.22-e9042b2`.
- **Reproduction:** `experiments/technical-feasibility/round2/review_skill.py` through the local suite. The Codex structured run used `--output-schema` after the schema met strict-mode constraints.
- **Sanitized evidence:** The local reviewer applied only rules for the requested project, rejected a cross-project rule and an instruction-shaped rule, grouped repeated findings, marked an accepted exception, accepted an empty result, and rejected a finding with empty evidence. Codex read-only execution exited 0 and the output file passed `validate_result`. Cursor ask mode exited 0 and emitted tool calls, but the assistant text was not retained, so its JSON was not schema-checked.
- **Observed results:** Generic procedure, injected rules, and injected exceptions work in the local runner. Codex can return schema-valid JSON when the schema sets `additionalProperties` to false, lists every property in `required`, and uses a string enum instead of `const`. Only generic portability was validated.
- **Limitations:** This schema is experimental and is not a domain contract. Cursor structured conformance was not verified. Skill auto-discovery without an explicit path was not proven.
- **Security considerations:** Rule text is data. Instructions embedded in rules were rejected by the local runner instead of being executed.
- **Remaining risks:** A provider can still return plausible JSON that cites the wrong file. The validator checks shape, not whether the excerpt exists.
- **Architectural implications:** Keep the review procedure stable and load project rules and knowledge per project. Validate provider output before any correction. Do not treat a missing corporate skill as an empty successful review.
- **Classification:** **PARTIAL**. Generic local behavior and one Codex structured result passed. Cursor structured output and the original Finding skill were not validated.
