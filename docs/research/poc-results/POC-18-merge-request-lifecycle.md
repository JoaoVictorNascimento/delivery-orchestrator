# POC-18 — Merge Request Lifecycle

- **Objective:** Exercise the real MR lifecycle against the isolated private GitLab.com lab.
- **Observed:** One MR was created with an explicit feature source and `main` target. The API returned IID/global ID, title/description, opened state, source/target, current head SHA, diff refs/version, and mergeability fields. A prior lookup checked for an existing source/target MR before creation. Its MR pipeline was discoverable and associated with the MR head SHA.
- **Classification:** **PARTIAL**. Creation, lookup-before-create, state, refs, diff version, pipeline association, and an explicit description update passed. The lost-ack reconciliation pattern is covered by POC-26. Title/target updates, complete pagination behavior, and duplicate-creation server behavior were not exercised. The MR remains open and unmerged.
- **Private references:** Exact URL and IDs are kept in the local private access note and mode-0600 manifest, not in this report.
