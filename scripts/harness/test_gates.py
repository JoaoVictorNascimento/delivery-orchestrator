#!/usr/bin/env python3
"""Exercise H00 gates in disposable synthetic Git repositories."""

from __future__ import annotations

import shutil
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path

SOURCE = Path(__file__).resolve().parents[2]


class GateTests(unittest.TestCase):
    def setUp(self) -> None:
        self.temp = tempfile.TemporaryDirectory(prefix="h00-gates-")
        self.addCleanup(self.temp.cleanup)
        self.root = Path(self.temp.name)
        self.git("init", "-q")
        (self.root / "scripts/harness").mkdir(parents=True)
        for name in ("scope.py", "check.py"):
            shutil.copyfile(SOURCE / "scripts/harness" / name, self.root / "scripts/harness" / name)
        (self.root / "docs/agentic-development").mkdir(parents=True)
        (self.root / "docs/agentic-development/README.md").write_text("# Synthetic harness\n")
        (self.root / "docs/README.md").write_text("# Synthetic docs\n")
        (self.root / "AGENTS.md").write_text("# Synthetic instructions\n")
        (self.root / "docs/note.md").write_text("# Synthetic note\n")
        for role in ("planner", "builder", "verifier", "integrator", "orchestrator"):
            skill = self.root / ".agents/skills" / f"h00-{role}" / "SKILL.md"
            skill.parent.mkdir(parents=True)
            skill.write_text(f"---\nname: h00-{role}\ndescription: synthetic\n---\n")
        (self.root / ".cursor").mkdir()
        (self.root / ".cursor/skills").symlink_to("../.agents/skills")
        self.git("add", ".")
        self.commit("baseline")
        self.base = self.git("rev-parse", "HEAD").stdout.strip()

    def git(self, *args: str) -> subprocess.CompletedProcess[str]:
        return subprocess.run(["git", "-c", "user.name=H00 Synthetic", "-c",
                               "user.email=synthetic@example.invalid", *args], cwd=self.root,
                              check=True, capture_output=True, text=True)

    def commit(self, message: str) -> None:
        self.git("commit", "-q", "-m", message)

    def gate(self, script: str, *args: str) -> subprocess.CompletedProcess[str]:
        return subprocess.run([sys.executable, str(self.root / "scripts/harness" / script), *args],
                              cwd=self.root, capture_output=True, text=True)

    def test_scope_approved_committed_change(self) -> None:
        (self.root / "docs/note.md").write_text("# Approved synthetic note\n")
        self.git("add", ".")
        self.commit("approved")
        result = self.gate("scope.py", "--base", self.base, "--allow", "docs/note.md")
        self.assertEqual(result.returncode, 0, result.stdout + result.stderr)
        self.assertIn("committed=1", result.stdout)

    def test_scope_rejects_committed_outside_ownership(self) -> None:
        (self.root / "outside.md").write_text("outside\n")
        self.git("add", ".")
        self.commit("outside")
        result = self.gate("scope.py", "--base", self.base, "--allow", "docs")
        self.assertEqual(result.returncode, 1)
        self.assertIn("OUT OF SCOPE [committed] outside.md", result.stdout)

    def test_scope_rejects_committed_change_later_reverted(self) -> None:
        (self.root / "outside.md").write_text("outside\n")
        self.git("add", "outside.md")
        self.commit("outside")
        self.git("rm", "outside.md")
        self.commit("revert outside")
        result = self.gate("scope.py", "--base", self.base, "--allow", "docs")
        self.assertEqual(result.returncode, 1)
        self.assertIn("OUT OF SCOPE [committed] outside.md", result.stdout)

    def test_scope_covers_staged_unstaged_and_untracked(self) -> None:
        (self.root / "staged.md").write_text("staged\n")
        self.git("add", "staged.md")
        (self.root / "AGENTS.md").write_text("unstaged\n")
        (self.root / "untracked.md").write_text("untracked\n")
        result = self.gate("scope.py", "--base", self.base, "--allow", "docs")
        self.assertEqual(result.returncode, 1)
        for category in ("staged", "unstaged", "untracked"):
            self.assertIn(f"OUT OF SCOPE [{category}]", result.stdout)

    def test_scope_checks_both_rename_paths_and_deletion(self) -> None:
        self.git("mv", "docs/note.md", "renamed.md")
        result = self.gate("scope.py", "--base", self.base, "--allow", "docs")
        self.assertEqual(result.returncode, 1)
        self.assertIn("renamed.md", result.stdout)
        self.git("rm", "AGENTS.md")
        result = self.gate("scope.py", "--base", self.base, "--allow", "docs")
        self.assertIn("AGENTS.md", result.stdout)

    def test_hygiene_accepts_clean_base(self) -> None:
        result = self.gate("check.py", "--base", self.base)
        self.assertEqual(result.returncode, 0, result.stdout + result.stderr)

    def test_hygiene_rejects_committed_staged_and_unstaged_whitespace(self) -> None:
        (self.root / "docs/note.md").write_text("committed  \n")
        self.git("add", "docs/note.md")
        self.commit("bad committed whitespace")
        (self.root / "staged.md").write_text("staged  \n")
        self.git("add", "staged.md")
        (self.root / "AGENTS.md").write_text("unstaged  \n")
        result = self.gate("check.py", "--base", self.base)
        self.assertEqual(result.returncode, 1)
        for category in ("committed", "staged", "unstaged"):
            self.assertIn(category, result.stdout)
        self.assertEqual(result.stdout.count("hygiene failed"), 3)

    def test_hygiene_rejects_committed_whitespace_later_reverted(self) -> None:
        (self.root / "docs/note.md").write_text("bad  \n")
        self.git("add", "docs/note.md")
        self.commit("bad whitespace")
        (self.root / "docs/note.md").write_text("# Synthetic note\n")
        self.git("add", "docs/note.md")
        self.commit("restore note")
        result = self.gate("check.py", "--base", self.base)
        self.assertEqual(result.returncode, 1)
        self.assertIn("committed", result.stdout)


if __name__ == "__main__":
    unittest.main()
