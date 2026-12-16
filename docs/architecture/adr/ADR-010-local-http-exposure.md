# ADR-010: Loopback HTTP with a Bearer Token and Snapshot Events

- Status: **Proposed** — accepted by merging slice S3
- Date: 2026-12-11

## Context

The control center needs to read delivery state live and to record human decisions (FR-19, FR-20, NFR-04, NFR-07). A listener on this machine can be reached by any web page the person visits (CSRF, DNS rebinding) and by other local processes. The decisions it accepts will later authorize real publications.

## Decision

- The coordinator process serves HTTP itself (ADR-004, ADR-006): `delivery serve` owns the data directory, so it is the only writer.
- Bind `127.0.0.1` only. There is no option to bind elsewhere.
- Every request must carry `Host: 127.0.0.1:<port>` or `localhost:<port>`; an `Origin`, when sent, must match it. Writes require an `Origin` and `application/json`. No CORS header is ever sent.
- Every `/api` request, reads included, requires `Authorization: Bearer <token>`. There is no cookie, so a browser never attaches the credential on its own.
- The token is 256 random bits kept in the data directory (mode `0600`) and printed in the link's fragment, which is not sent to servers. The page moves it to `sessionStorage` and removes it from the address bar.
- Responses set a same-origin content security policy and refuse framing. Static files are read once at startup; a request path is never turned into a file path.
- Live state is a server-sent event stream read with `fetch` (`EventSource` cannot send the header). Each connection and each visible change sends the **full snapshot**; heartbeats let the page detect silence and mark what it shows as stale. The server sends one every second and the page treats 3 s of silence as disconnection, which is about one second above NFR-07's 2 s target: two missed beats are tolerated so that a busy but healthy server is not flagged. Accepted decisions stay locked in the page until a snapshot shows their effect.
- A decision names its pending request; `resume`, `reconcile`, `cancel` and `complete` quote the number of events the person saw. Either way a stale or repeated command is refused with `409`. Readiness read by a poll adds no event; `complete` reads the evidence again itself.

## Alternatives

- Session cookie: works with `EventSource`, but then CSRF protection rests entirely on `Origin` checks.
- Event log with a cursor, or WebSocket: more machinery than the current data volume needs.
- Polling: simpler, but slower to show changes and to notice disconnection.

## Consequences

- Reconnecting needs no replay logic. Snapshots grow with history; add a cursor and pagination when that matters.
- Protects against other web pages and other users. It does **not** protect against processes of the same user, which can read the token file or the database. S6 narrowed this without closing it: see the amendment below.
- Plain HTTP: traffic stays on the loopback interface.
- Amended by S6: the token is generated at each start, held in memory and printed once in the link; it is not stored in the data directory (a stale `access-token` file is deleted at start). An open tab cannot reconnect after a restart and shows the unauthorized state until the new link is opened. The orchestrator puts the token in no child's environment or arguments.
- This removes one way for a process of the same user to approve: reading a token file. **It does not contain such a process.** It can still write the database, and may find the token in browser storage, history or terminal output. On macOS, the agent and the checks that run its code are additionally sandboxed, which blocks the paths tested but not every one; on Linux and elsewhere there is no operating-system containment. See the [S6 threat model](../../security/S6_THREAT_MODEL.md).
- The default data directory is now `~/.delivery-orchestrator/control-center`, outside any working copy an agent edits.
