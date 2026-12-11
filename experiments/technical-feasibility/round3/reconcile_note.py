"""Demonstrate recovery after a successful note write with a lost acknowledgement."""

from __future__ import annotations

import hashlib
import json
import os
from pathlib import Path
import sys

from common import api, manifest, verify_before_mutation


def main() -> None:
    m = manifest()
    repo = Path(m["local_directory"])
    operation_dir = Path.home() / ".local" / "share" / "delivery-orchestrator" / "round3-operations"
    operation_dir.mkdir(mode=0o700, parents=True, exist_ok=True)
    ledger_path = operation_dir / "lost-ack-note.json"
    marker = "[R3-LOST-ACK-NOTE-001]"
    body = f"{marker} Synthetic operation used to verify lookup-based reconciliation after a lost response."
    fingerprint = hashlib.sha256(body.encode()).hexdigest()
    base = f"projects/{m['project_id']}/merge_requests/1"

    if ledger_path.exists():
        ledger = json.loads(ledger_path.read_text(encoding="utf-8"))
        if ledger.get("payload_sha256") != fingerprint or ledger.get("target") != base:
            raise RuntimeError("stored operation identity does not match this request")
    else:
        ledger = {
            "operation_id": "r3-lost-ack-note-001",
            "target": base,
            "marker": marker,
            "payload_sha256": fingerprint,
            "state": "pending",
        }
        ledger_path.write_text(json.dumps(ledger, indent=2) + "\n", encoding="utf-8")
        os.chmod(ledger_path, 0o600)

    notes = json.loads(api(base + "/notes?per_page=100").stdout)
    matches = [note for note in notes if marker in note.get("body", "")]
    if len(matches) > 1:
        ledger["state"] = "unknown_duplicate"
        ledger_path.write_text(json.dumps(ledger, indent=2) + "\n", encoding="utf-8")
        raise RuntimeError("multiple matching effects require human review")

    if matches:
        ledger["state"] = "reconciled"
        ledger["external_note_id"] = matches[0]["id"]
        ledger_path.write_text(json.dumps(ledger, indent=2) + "\n", encoding="utf-8")
        print(json.dumps({"operation_id": ledger["operation_id"], "state": "reconciled", "duplicate_count": 0}))
        return

    if "--send-and-discard-ack" in sys.argv:
        if ledger.get("state") != "pending":
            raise RuntimeError("only a pending operation can be sent")
        verify_before_mutation(repo)
        api(base + "/notes", "--method", "POST", "--raw-field", f"body={body}")
        # Intentionally discard the successful response; a separate invocation
        # performs GET-based reconciliation instead of blind retry.
        print(json.dumps({"operation_id": ledger["operation_id"], "state": "acknowledgement_discarded"}))
        return

    print(json.dumps({"operation_id": ledger["operation_id"], "state": "pending_no_remote_effect"}))


if __name__ == "__main__":
    main()
