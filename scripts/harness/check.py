#!/usr/bin/env python3
"""Offline hygiene checks for current H00 files; no product test claims."""

from __future__ import annotations

import argparse
import re
import subprocess
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
FILES = [ROOT / "AGENTS.md", ROOT / "docs/README.md"]
FILES += sorted((ROOT / "docs/agentic-development").rglob("*.md"))
FILES += sorted((ROOT / ".agents/skills").rglob("SKILL.md"))
LINK = re.compile(r"(?<!!)\[[^]]+\]\(([^)]+)\)")


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--base", help="Task base commit for committed-change hygiene")
    args = parser.parse_args()
    issues: list[str] = []
    for path in FILES:
        text = path.read_text(encoding="utf-8")
        for number, line in enumerate(text.splitlines(), 1):
            if line.rstrip() != line:
                issues.append(f"{path.relative_to(ROOT)}:{number}: trailing whitespace")
            if line.startswith(("<<<<<<< ", "=======", ">>>>>>> ")):
                issues.append(f"{path.relative_to(ROOT)}:{number}: conflict marker")
        for target in LINK.findall(text):
            if target.startswith(("http:", "https:", "#", "mailto:")):
                continue
            local = (path.parent / target.split("#", 1)[0]).resolve()
            if not local.exists():
                issues.append(f"{path.relative_to(ROOT)}: broken link {target}")
    skills = ROOT / ".agents/skills"
    for role in ("planner", "builder", "verifier", "integrator", "orchestrator"):
        file = skills / f"h00-{role}" / "SKILL.md"
        if not file.is_file() or not file.read_text(encoding="utf-8").startswith("---\n"):
            issues.append(f"missing or malformed skill: {role}")
    pointer = ROOT / ".cursor/skills"
    if not pointer.is_symlink() or pointer.resolve() != skills.resolve():
        issues.append("Cursor skill pointer does not resolve to canonical skills")
    checks = [("staged", ["git", "diff", "--cached", "--check"]),
              ("unstaged", ["git", "diff", "--check"])]
    if args.base:
        base = subprocess.run(["git", "rev-parse", "--verify", f"{args.base}^{{commit}}"],
                              cwd=ROOT, capture_output=True, text=True)
        if base.returncode:
            issues.append(f"invalid base commit: {args.base}")
        else:
            ancestor = subprocess.run(["git", "merge-base", "--is-ancestor", base.stdout.strip(), "HEAD"],
                                      cwd=ROOT, capture_output=True)
            if ancestor.returncode:
                issues.append(f"base is not an ancestor of HEAD: {args.base}")
            else:
                history = subprocess.check_output(
                    ["git", "rev-list", "--parents", "--reverse", f"{base.stdout.strip()}..HEAD"],
                    cwd=ROOT, text=True)
                for line in history.splitlines():
                    commit, *parents = line.split()
                    for parent in parents:
                        checks.append((f"committed {commit[:12]}",
                                       ["git", "diff", "--check", parent, commit]))
    for label, command in checks:
        diff = subprocess.run(command, cwd=ROOT, capture_output=True, text=True)
        if diff.returncode:
            issues.append(f"{label} hygiene failed: {diff.stdout.strip()} {diff.stderr.strip()}")
    for issue in issues:
        print(f"FAIL {issue}")
    print(f"H00 hygiene: {len(FILES)} Markdown files, {len(issues)} issue(s)")
    return bool(issues)


if __name__ == "__main__":
    raise SystemExit(main())
