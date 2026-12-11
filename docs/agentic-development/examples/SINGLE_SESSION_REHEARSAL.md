# Single-Session Role Rehearsal — H00-SYN-01

**Boundary:** One assistant simulated four responsibilities in one session on 2026-11-29. This is a process exercise, not independent agent review, Cursor/Codex skill-loading evidence, Vibe Kanban integration, or product validation.

## Planner / Task Brief

- Objective: add one clearly synthetic note showing an H00 documentation task.
- Non-goals: product behavior, provider calls, external writes and tool setup.
- Context: root `AGENTS.md`, H00 Definition of Done and accepted eight-context M03 scope.
- Owned path: `docs/agentic-development/examples/SYNTHETIC_NOTE.md`.
- Dependencies: Foundation templates and check scripts.
- Acceptance: note is labeled synthetic, stays within H00 documentation, and passes local H00 hygiene.
- Evidence: exact note diff, check command result and finding disposition.
- Risk: a single-session reviewer is not independent.

## Builder / Implementation Handoff

The Builder responsibility created `SYNTHETIC_NOTE.md` with a short explanation of the exercise. Initial heading was `Rehearsal Note`. The note had no product effect and used no provider account, credential or external service.

## Verifier / Review Findings

**H00-SYN-01-F1 — low, documentation, addressed.** The initial heading did not explicitly identify the artifact as synthetic. Location: `docs/agentic-development/examples/SYNTHETIC_NOTE.md:1`. Acceptance source: Task Brief above. The Builder response changed the heading to `Synthetic Rehearsal Note` and the body to say `synthetic example`. The Verifier responsibility re-read the final note and found the label present. This is a self-review simulation; no independent agent performed this review.

## Evidence Manifest

- Task: H00-SYN-01; changed path: `docs/agentic-development/examples/SYNTHETIC_NOTE.md`.
- Data: synthetic text only. Network/credentials/provider calls: none.
- Applicable command: `python3 scripts/harness/check.py` — exit 0, `H00 hygiene: 23 Markdown files, 0 issue(s)` at the rehearsal check.
- Scope check: synthetic disposable Git checkout with one `docs/note.md` file. `scope.py --allow docs` exited 0; `scope.py --allow other` exited 1 and identified the out-of-scope path. Pre-existing user changes in the actual checkout were preserved.
- Finding: H00-SYN-01-F1 addressed by the final note; no finding engine or schema used.

## Integrator / Integration Handoff

The Integrator responsibility checked that the note and rehearsal report are H00 documentation, recorded local check results, and left all changes unmerged and unpushed. This exercise establishes that the templates can express a simple task/finding loop. Real independent review and Cursor-to-Codex handoff remain for the separately authorized operational smoke test.
