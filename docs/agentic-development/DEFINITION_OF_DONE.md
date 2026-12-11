# H00 Definition of Done

A repository task is complete when its Task Brief acceptance criteria are met; changed paths stay within assigned ownership; applicable checks have recorded commands and exit codes; the Evidence Manifest allows a reviewer to reproduce the result; and an independent Verifier has reviewed the exact diff. Open findings and unavailable checks remain visible in the handoff. The Integrator records the integrated state and any human decision still required. A file existing or an agent saying “done” is insufficient evidence.

For H00 Foundation, checks are limited to repository hygiene, scope and documented local commands. No application build, lint, typecheck or product test command exists yet. Do not claim that the POC suite is a product gate. Never change product behavior, accepted decisions, quality thresholds, or external state to make a task appear complete.
