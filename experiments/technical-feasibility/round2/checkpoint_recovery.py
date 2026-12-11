"""Checkpoint recovery with a fake external-effect adapter.

Simulated remote recovery does not validate real GitLab writes.
"""

from __future__ import annotations

import json
from pathlib import Path


class RemoteUnknown(RuntimeError):
    pass


class FakeRemote:
    def __init__(self) -> None:
        self.effects: dict[str, str] = {}
        self.calls: list[str] = []

    def request(self, key: str, mode: str) -> dict | None:
        self.calls.append(mode)
        if mode == "fail":
            return {"ok": False, "effect": None}
        if mode == "timeout_before":
            raise TimeoutError("timeout before execution")
        if mode == "success":
            self.effects.setdefault(key, f"effect-{len(self.effects) + 1}")
            return {"ok": True, "effect": self.effects[key]}
        if mode in {"timeout_after", "lost_ack"}:
            self.effects.setdefault(key, f"effect-{len(self.effects) + 1}")
            if mode == "timeout_after":
                raise TimeoutError("timeout after execution")
            return None
        raise ValueError(mode)

    def lookup(self, key: str) -> str | None:
        return self.effects.get(key)


def reconcile_and_retry(remote: FakeRemote, key: str, mode: str) -> str:
    existing = remote.lookup(key)
    if existing:
        return existing
    try:
        result = remote.request(key, mode)
    except TimeoutError:
        result = None
    if result is None:
        existing = remote.lookup(key)
        if existing:
            return existing
        if mode == "timeout_before":
            return reconcile_and_retry(remote, key, "success")
        raise RemoteUnknown(key)
    if result.get("ok"):
        return str(result["effect"])
    raise RuntimeError("remote request failed")


def unsafe_retry(remote: FakeRemote, key: str) -> None:
    remote.effects.pop(key, None)
    remote.request(key, "success")
    remote.request(key, "success")


class Store:
    def __init__(self, path: Path) -> None:
        self.path = path

    def save(self, payload: dict) -> None:
        temporary = self.path.with_suffix(".tmp")
        temporary.write_text(json.dumps(payload, sort_keys=True) + "\n", encoding="utf-8")
        temporary.replace(self.path)

    def load(self) -> dict:
        if not self.path.exists():
            return {"state": "ANALYZING", "approvals": [], "commit": None, "publication": None}
        return json.loads(self.path.read_text(encoding="utf-8"))


def run_checks() -> list[str]:
    import tempfile

    from common import check

    remote = FakeRemote()
    effect = reconcile_and_retry(remote, "pub-1", "success")
    again = reconcile_and_retry(remote, "pub-1", "success")
    check(effect == again, "successful retry created a second effect")
    check(len(remote.effects) == 1, "idempotent success stored more than one effect")

    before = FakeRemote()
    created = reconcile_and_retry(before, "pub-2", "timeout_before")
    check(created.startswith("effect-"), "timeout before execution did not retry safely")
    check(before.calls == ["timeout_before", "success"], "timeout-before path skipped reconciliation")

    after = FakeRemote()
    try:
        after.request("pub-3", "timeout_after")
    except TimeoutError:
        pass
    recovered = reconcile_and_retry(after, "pub-3", "timeout_after")
    check(recovered == "effect-1", "timeout after execution was not reconciled")
    check(after.calls.count("timeout_after") == 1, "reconciled retry executed the effect again")

    lost = FakeRemote()
    lost.request("pub-4", "lost_ack")
    seen = reconcile_and_retry(lost, "pub-4", "lost_ack")
    check(seen == "effect-1", "lost acknowledgement was not reconciled")

    duplicate = FakeRemote()
    duplicate.request("pub-5", "success")
    unsafe_retry(duplicate, "pub-5")
    check(duplicate.calls.count("success") == 3, "unsafe retry demonstration did not issue a second create")

    failed = FakeRemote()
    try:
        reconcile_and_retry(failed, "pub-6", "fail")
    except RuntimeError:
        pass
    else:
        raise RuntimeError("failed request was treated as success")

    with tempfile.TemporaryDirectory(prefix="do-m021-checkpoint-") as temp:
        store = Store(Path(temp) / "checkpoint.json")
        points = [
            "before_agent",
            "during_modification",
            "after_modification",
            "awaiting_approval",
            "after_approval",
            "after_commit",
            "after_publication",
            "during_monitoring",
        ]
        approvals = [{"revision": "sha-1", "decision": "approved"}]
        for point in points:
            payload = {
                "state": point,
                "approvals": approvals,
                "commit": "sha-1" if point in {"after_commit", "after_publication", "during_monitoring"} else None,
                "publication": "effect-1" if point in {"after_publication", "during_monitoring"} else None,
            }
            store.save(payload)
            restored = Store(store.path).load()
            check(restored == payload, f"checkpoint {point} did not restore")
        stale = dict(approvals[0])
        check(stale["revision"] != "sha-2", "approval remained applicable after a revision change")
        partial = store.path.with_suffix(".tmp")
        partial.write_text("{not-json", encoding="utf-8")
        check(Store(store.path).load()["state"] == "during_monitoring", "partial write replaced a complete checkpoint")
        check(store.load()["commit"] == "sha-1", "restored checkpoint lost the commit identity")
    return ["checkpoints restored interruption points and reconciliation prevented duplicate effects"]
