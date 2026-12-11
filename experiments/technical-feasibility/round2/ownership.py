"""Workspace write ownership keyed by Git common directory.

A provider turn-completed event does not release ownership. Separate worktrees
that share a common Git directory share one ownership slot.
"""

from __future__ import annotations

import fcntl
from hashlib import sha256
import json
import os
from pathlib import Path

from common import git_common_dir


class Busy(RuntimeError):
    pass


class OwnershipError(PermissionError):
    pass


def _pid_alive(pid: int) -> bool:
    try:
        os.kill(pid, 0)
    except ProcessLookupError:
        return False
    except PermissionError:
        return True
    return True


class WorkspaceLock:
    def __init__(self, repo: Path, lock_dir: Path) -> None:
        self.repo = repo
        self.identity = str(git_common_dir(repo))
        lock_dir.mkdir(parents=True, exist_ok=True)
        safe_name = sha256(self.identity.encode()).hexdigest()[:16]
        self.path = lock_dir / f"{safe_name}.lock"
        self._handle = None
        self.reconciled = False

    def acquire(self) -> dict:
        self._handle = self.path.open("a+", encoding="utf-8")
        try:
            fcntl.flock(self._handle.fileno(), fcntl.LOCK_EX | fcntl.LOCK_NB)
        except BlockingIOError as exc:
            self._handle.close()
            self._handle = None
            raise Busy(self.identity) from exc
        self._handle.seek(0)
        raw = self._handle.read()
        previous = json.loads(raw) if raw.strip() else None
        self.reconciled = bool(previous and not _pid_alive(int(previous["pid"])))
        record = {"pid": os.getpid(), "identity": self.identity, "reconciled_previous": self.reconciled}
        self._handle.seek(0)
        self._handle.truncate()
        self._handle.write(json.dumps(record))
        self._handle.flush()
        return record

    def release(self, *, process_exited: bool, child_pids: list[int], turn_completed: bool) -> None:
        if turn_completed and not process_exited:
            raise OwnershipError("turn completion does not release write ownership")
        if not process_exited:
            raise OwnershipError("owning process has not exited")
        alive = [pid for pid in child_pids if _pid_alive(pid)]
        if alive:
            raise OwnershipError("managed writer processes are still running")
        if self._handle is None:
            raise OwnershipError("lock is not held")
        self._handle.seek(0)
        self._handle.truncate()
        self._handle.flush()
        fcntl.flock(self._handle.fileno(), fcntl.LOCK_UN)
        self._handle.close()
        self._handle = None


def run_checks() -> list[str]:
    import subprocess
    import sys
    import tempfile
    import textwrap
    import time

    from common import check, init_repo

    with tempfile.TemporaryDirectory(prefix="do-m021-own-") as temp:
        root = Path(temp)
        locks = root / "locks"
        first = init_repo(root / "repo-a")
        (first / "file.txt").write_text("base\n")
        from common import git

        git(first, "add", "file.txt")
        git(first, "commit", "-qm", "base")
        other = init_repo(root / "repo-b")
        (other / "file.txt").write_text("base\n")
        git(other, "add", "file.txt")
        git(other, "commit", "-qm", "base")

        worktree = root / "repo-a-wt"
        git(first, "worktree", "add", "-q", "-b", "feature", str(worktree))
        check(git_common_dir(first) == git_common_dir(worktree), "worktrees must share the Git common directory")
        git(worktree, "commit", "-qm", "feature commit", "--allow-empty")
        feature_from_main = git(first, "rev-parse", "feature").strip()
        feature_from_wt = git(worktree, "rev-parse", "feature").strip()
        check(feature_from_main == feature_from_wt, "worktree ref update was not visible through the main checkout")

        holder = WorkspaceLock(first, locks)
        holder.acquire()
        child = subprocess.Popen(["sleep", "30"])
        try:
            holder.release(process_exited=False, child_pids=[], turn_completed=True)
        except OwnershipError as exc:
            check("turn completion" in str(exc), "turn completion should not release ownership")
        else:
            raise OwnershipError("turn completion released ownership")
        try:
            holder.release(process_exited=True, child_pids=[child.pid], turn_completed=True)
        except OwnershipError as exc:
            check("still running" in str(exc), "live child should block release")
        else:
            raise OwnershipError("live child did not block release")
        child.kill()
        child.wait(timeout=5)
        holder.release(process_exited=True, child_pids=[child.pid], turn_completed=True)

        module_dir = str(Path(__file__).resolve().parent)
        script = textwrap.dedent(
            """
            import sys, time
            from pathlib import Path
            sys.path.insert(0, sys.argv[3])
            from ownership import WorkspaceLock
            lock = WorkspaceLock(Path(sys.argv[1]), Path(sys.argv[2]))
            lock.acquire()
            time.sleep(60)
            """
        )
        proc = subprocess.Popen([sys.executable, "-c", script, str(first), str(locks), module_dir])
        deadline = time.time() + 5
        while time.time() < deadline:
            if proc.poll() is not None:
                raise OwnershipError("lock holder exited before the contention check")
            if WorkspaceLock(first, locks).path.exists() and str(proc.pid) in WorkspaceLock(first, locks).path.read_text(encoding="utf-8"):
                break
            time.sleep(0.05)
        else:
            raise OwnershipError("lock holder did not record its process id")
        try:
            WorkspaceLock(worktree, locks).acquire()
        except Busy:
            pass
        else:
            proc.kill()
            raise OwnershipError("second worktree acquired a shared repository")
        independent = WorkspaceLock(other, locks)
        independent.acquire()
        check(independent.identity != git_common_dir(first).as_posix(), "independent repositories shared a lock identity")
        proc.kill()
        proc.wait(timeout=5)
        recovered = WorkspaceLock(first, locks)
        record = recovered.acquire()
        check(record["reconciled_previous"] is True, "abandoned ownership was not reconciled")
        recovered.release(process_exited=True, child_pids=[], turn_completed=False)
        independent.release(process_exited=True, child_pids=[], turn_completed=False)
    return ["workspace ownership isolated repositories, shared worktree identity, and abandoned locks"]
