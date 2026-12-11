"""Experimental workflow guards. Not the production state model."""

from __future__ import annotations

STATES = (
    "ANALYZING",
    "CORRECTING",
    "VALIDATING",
    "AWAITING_APPROVAL",
    "APPROVED",
    "COMMITTING",
    "PUBLISHING",
    "MONITORING",
    "BLOCKED",
    "INTERRUPTED",
)

_TRANSITIONS = {
    "ANALYZING": {"CORRECTING", "BLOCKED", "INTERRUPTED"},
    "CORRECTING": {"VALIDATING", "BLOCKED", "INTERRUPTED"},
    "VALIDATING": {"AWAITING_APPROVAL", "CORRECTING", "BLOCKED", "INTERRUPTED"},
    "AWAITING_APPROVAL": {"APPROVED", "CORRECTING", "BLOCKED", "INTERRUPTED"},
    "APPROVED": {"COMMITTING", "AWAITING_APPROVAL", "BLOCKED", "INTERRUPTED"},
    "COMMITTING": {"PUBLISHING", "BLOCKED", "INTERRUPTED"},
    "PUBLISHING": {"MONITORING", "BLOCKED", "INTERRUPTED"},
    "MONITORING": {"CORRECTING", "BLOCKED", "INTERRUPTED"},
    "BLOCKED": {"ANALYZING", "CORRECTING", "INTERRUPTED"},
    "INTERRUPTED": set(STATES) - {"INTERRUPTED"},
}


class GuardError(PermissionError):
    pass


class Machine:
    def __init__(self) -> None:
        self.state = "ANALYZING"
        self.active_writers = 0
        self.validated = False
        self.approval_tree: str | None = None
        self.current_tree: str | None = None
        self.managed_processes_exited = True

    def transition(self, target: str) -> None:
        if target not in _TRANSITIONS[self.state]:
            raise GuardError(f"illegal transition {self.state} -> {target}")
        self.state = target

    def begin_correction(self) -> None:
        self.transition("CORRECTING")
        self.active_writers += 1
        self.managed_processes_exited = False
        self.validated = False

    def finish_correction(self) -> None:
        if self.state != "CORRECTING":
            raise GuardError("correction is not active")
        if self.active_writers < 1:
            raise GuardError("no writer to finish")
        self.active_writers -= 1
        self.managed_processes_exited = self.active_writers == 0

    def note_turn_completed(self) -> None:
        """Provider turn completion is not the end of write ownership."""
        return

    def commit(self) -> None:
        if self.active_writers > 0 or not self.managed_processes_exited:
            raise GuardError("commit rejected while modification is ongoing")
        if self.state == "CORRECTING":
            raise GuardError("commit rejected while modification is ongoing")
        if not self.validated:
            raise GuardError("commit rejected before required validation")
        if self.state != "APPROVED":
            raise GuardError("commit rejected before required human approval")
        if self.approval_tree is None or self.approval_tree != self.current_tree:
            raise GuardError("commit rejected because approval does not match the current tree")
        self.transition("COMMITTING")

    def publish(self) -> None:
        if self.state != "COMMITTING":
            raise GuardError("publish rejected outside commit")
        if self.approval_tree is None or self.approval_tree != self.current_tree:
            raise GuardError("publish rejected because approval is stale")
        self.transition("PUBLISHING")


def run_checks() -> list[str]:
    from common import check

    machine = Machine()
    try:
        machine.commit()
    except GuardError as exc:
        check("validation" in str(exc) or "approval" in str(exc), "commit before the workflow was ready should be rejected")
    else:
        raise GuardError("commit before the workflow was ready was accepted")

    machine.begin_correction()
    check(machine.state == "CORRECTING", "write state not entered")
    machine.note_turn_completed()
    check(machine.active_writers == 1, "turn completion released a writer")
    try:
        machine.commit()
    except GuardError as exc:
        check("modification" in str(exc), "commit during correction should be rejected")
    else:
        raise GuardError("commit during correction was accepted")

    machine.finish_correction()
    machine.transition("VALIDATING")
    try:
        machine.commit()
    except GuardError as exc:
        check("validation" in str(exc), "commit before validation should be rejected")
    else:
        raise GuardError("commit before validation was accepted")

    machine.validated = True
    machine.transition("AWAITING_APPROVAL")
    try:
        machine.commit()
    except GuardError as exc:
        check("approval" in str(exc), "commit before approval should be rejected")
    else:
        raise GuardError("commit before approval was accepted")

    machine.approval_tree = "tree-approved"
    machine.current_tree = "tree-approved"
    machine.transition("APPROVED")
    machine.commit()
    check(machine.state == "COMMITTING", "authorized commit did not enter COMMITTING")

    machine.current_tree = "tree-mutated"
    try:
        machine.publish()
    except GuardError as exc:
        check("stale" in str(exc), "stale approval should reject publication")
    else:
        raise GuardError("stale approval was published")

    machine.current_tree = "tree-approved"
    machine.publish()
    check(machine.state == "PUBLISHING", "fresh approval should allow publication")
    return ["workflow guards rejected unsafe commits and stale publication"]
