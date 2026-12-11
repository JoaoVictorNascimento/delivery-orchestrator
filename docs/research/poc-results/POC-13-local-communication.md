# POC-13 — Local Communication

- **Objective:** Exercise loopback REST, SSE replay, and a minimal MCP tool host without exposing dangerous tools.
- **Acceptance criteria:** Local startup, loopback binding, health, structured request and response, event order, disconnect and reconnect, duplicate suppression, authorization and origin checks, clean shutdown, and harmless MCP discovery.
- **Environment:** Python `ThreadingHTTPServer` on `127.0.0.1` and an ephemeral port. A subprocess spoke line-delimited JSON-RPC for the MCP subset.
- **Tool versions:** Python 3.13.5.
- **Reproduction:** `experiments/technical-feasibility/round2/local_services.py` through the local suite.
- **Sanitized evidence:** Health returned 200. Echo without a bearer token returned 401. A foreign origin returned 403. An authorized echo returned the message. SSE events were ordered. `Last-Event-ID` omitted the earlier event and returned the later ones. Duplicate ids were ignored by the test client. The server shut down in the test. MCP `initialize` and `tools/list` exposed only `echo_synthetic`. A `shell` call was rejected.
- **Observed results:** A finite SSE response with ids and `Last-Event-ID` recovered missed events in this experiment. It is not an infinite dashboard stream. The MCP process implements a small subset, not the full specification. The GitLab MCP server in the agent session is separate and is not this experiment; its user read returned 403.
- **Limitations:** No browser client, TLS, or multi-user session was tested. Reconnect used a second request rather than a dropped long-lived socket.
- **Security considerations:** The server bound to loopback. No Git, shell, credential, or filesystem tool was registered.
- **Architectural implications:** Dashboard transport can be local REST plus SSE with monotonic ids. MCP tools for the product should be explicit and should not include a general shell. External MCP servers need their own capability and credential checks.
- **Classification:** **PASS** for the local experiment. It does not implement the production dashboard or MCP server.
