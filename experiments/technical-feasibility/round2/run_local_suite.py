#!/usr/bin/env python3
"""Run the local Round 2 experiments that do not call an agent provider."""

from __future__ import annotations

import traceback


MODULES = [
    "usage_normalizer",
    "workflow_machine",
    "ownership",
    "approval_integrity",
    "checkpoint_recovery",
    "knowledge_store",
    "local_services",
    "credentials",
    "gitlab_env",
    "pipeline_classifier",
    "reviewer_fallback",
    "review_skill",
    "delivery_skills",
    "e2e_scenario",
]


def main() -> int:
    failures = 0
    for name in MODULES:
        try:
            module = __import__(name)
            messages = module.run_checks()
        except Exception:
            failures += 1
            print(f"FAIL {name}")
            traceback.print_exc()
            continue
        for message in messages:
            print(f"PASS {name}: {message}")
    print(f"LOCAL_SUITE failures={failures} modules={len(MODULES)}")
    return 1 if failures else 0


if __name__ == "__main__":
    raise SystemExit(main())
