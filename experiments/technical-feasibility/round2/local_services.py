"""Loopback REST, SSE, and a minimal MCP tool host.

No Git, shell, credential, or filesystem tools are exposed.
"""

from __future__ import annotations

import json
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
import threading


class ServiceState:
    def __init__(self) -> None:
        self.events: list[dict] = []

    def publish(self, data: str) -> dict:
        event = {"id": len(self.events) + 1, "data": data}
        self.events.append(event)
        return event


class Handler(BaseHTTPRequestHandler):
    server_version = "DeliveryOrchestratorExperiment/0.1"

    def log_message(self, format: str, *args) -> None:
        return

    def _origin_allowed(self) -> bool:
        origin = self.headers.get("Origin")
        return origin is None or origin in {"http://127.0.0.1", "http://localhost"}

    def _authorized(self) -> bool:
        if not self._origin_allowed():
            self.send_error(403)
            return False
        if self.headers.get("Authorization") != "Bearer synthetic-demo":
            self.send_error(401)
            return False
        return True

    def _json(self, status: int, payload: dict) -> None:
        body = json.dumps(payload).encode()
        self.send_response(status)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        try:
            self.wfile.write(body)
        except (BrokenPipeError, ConnectionResetError):
            return

    def do_GET(self) -> None:
        if self.path == "/health":
            self._json(200, {"status": "ok"})
            return
        if self.path != "/events":
            self.send_error(404)
            return
        if not self._authorized():
            return
        last = int(self.headers.get("Last-Event-ID") or "0")
        chunks = []
        for event in self.server.state.events:
            if event["id"] > last:
                chunks.append(f"id: {event['id']}\ndata: {event['data']}\n\n")
        body = "".join(chunks).encode()
        self.send_response(200)
        self.send_header("Content-Type", "text/event-stream")
        self.send_header("Cache-Control", "no-cache")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        try:
            self.wfile.write(body)
        except (BrokenPipeError, ConnectionResetError):
            return

    def do_POST(self) -> None:
        if self.path != "/echo":
            self.send_error(404)
            return
        if not self._authorized():
            return
        length = int(self.headers.get("Content-Length") or "0")
        raw = self.rfile.read(length)
        try:
            payload = json.loads(raw.decode() or "{}")
        except json.JSONDecodeError:
            self._json(400, {"error": "invalid json"})
            return
        self._json(200, {"echo": payload.get("message")})


def start_server() -> tuple[ThreadingHTTPServer, threading.Thread]:
    server = ThreadingHTTPServer(("127.0.0.1", 0), Handler)
    server.state = ServiceState()
    thread = threading.Thread(target=server.serve_forever, daemon=True)
    thread.start()
    return server, thread


def mcp_server() -> None:
    import sys

    tools = [
        {
            "name": "echo_synthetic",
            "description": "Return a synthetic string. This tool has no side effects.",
            "inputSchema": {"type": "object", "properties": {"text": {"type": "string"}}, "required": ["text"]},
        }
    ]
    for line in sys.stdin:
        if not line.strip():
            continue
        message = json.loads(line)
        method = message.get("method")
        if method == "initialize":
            result = {"protocolVersion": "2024-11-05", "capabilities": {"tools": {}}}
        elif method == "tools/list":
            result = {"tools": tools}
        elif method == "tools/call":
            name = message.get("params", {}).get("name")
            if name != "echo_synthetic":
                result = {"isError": True, "content": [{"type": "text", "text": "tool rejected"}]}
            else:
                text = str(message.get("params", {}).get("arguments", {}).get("text", ""))
                result = {"content": [{"type": "text", "text": text}]}
        else:
            result = {"isError": True, "content": [{"type": "text", "text": "method rejected"}]}
        sys.stdout.write(json.dumps({"jsonrpc": "2.0", "id": message.get("id"), "result": result}) + "\n")
        sys.stdout.flush()


def _request(port: int, method: str, path: str, *, token: str | None, origin: str | None, body: dict | None = None, last_event: int | None = None) -> tuple[int, bytes]:
    import http.client

    connection = http.client.HTTPConnection("127.0.0.1", port, timeout=3)
    headers = {}
    if token is not None:
        headers["Authorization"] = f"Bearer {token}"
    if origin is not None:
        headers["Origin"] = origin
    if last_event is not None:
        headers["Last-Event-ID"] = str(last_event)
    raw = None if body is None else json.dumps(body)
    if raw is not None:
        headers["Content-Type"] = "application/json"
    connection.request(method, path, body=raw, headers=headers)
    response = connection.getresponse()
    payload = response.read()
    status = response.status
    connection.close()
    return status, payload


def run_checks() -> list[str]:
    import subprocess
    import sys

    from common import check

    server, _thread = start_server()
    port = server.server_address[1]
    try:
        check(server.server_address[0] == "127.0.0.1", "service was not bound to loopback")
        status, body = _request(port, "GET", "/health", token=None, origin=None)
        check(status == 200 and json.loads(body)["status"] == "ok", "health check failed")
        status, _ = _request(port, "POST", "/echo", token=None, origin=None, body={"message": "x"})
        check(status == 401, "missing token was accepted")
        status, _ = _request(port, "POST", "/echo", token="synthetic-demo", origin="https://example.invalid", body={"message": "x"})
        check(status == 403, "foreign origin was accepted")
        status, body = _request(port, "POST", "/echo", token="synthetic-demo", origin="http://127.0.0.1", body={"message": "alpha"})
        check(status == 200 and json.loads(body)["echo"] == "alpha", "authorized echo failed")

        server.state.publish("one")
        server.state.publish("two")
        status, body = _request(port, "GET", "/events", token="synthetic-demo", origin=None)
        text = body.decode()
        check("id: 1" in text and "id: 2" in text and text.index("id: 1") < text.index("id: 2"), "SSE order was lost")
        server.state.publish("three")
        status, body = _request(port, "GET", "/events", token="synthetic-demo", origin=None, last_event=1)
        replay = body.decode()
        check("id: 1" not in replay and "id: 2" in replay and "id: 3" in replay, "SSE resume did not recover missed events")
        seen: set[int] = set()
        accepted = []
        for block in replay.split("\n\n"):
            if not block.strip():
                continue
            event_id = int(block.split("id: ", 1)[1].split("\n", 1)[0])
            if event_id in seen:
                continue
            seen.add(event_id)
            accepted.append(event_id)
        check(accepted == [2, 3], "duplicate SSE ids were not suppressed")

        connection_status, _ = _request(port, "GET", "/events", token="synthetic-demo", origin=None, last_event=3)
        check(connection_status == 200, "client reconnect failed")
    finally:
        server.shutdown()
        server.server_close()

    proc = subprocess.Popen(
        [sys.executable, str(__file__), "mcp"],
        stdin=subprocess.PIPE,
        stdout=subprocess.PIPE,
        text=True,
    )

    def rpc(identifier: int, method: str, params: dict | None = None) -> dict:
        assert proc.stdin is not None and proc.stdout is not None
        proc.stdin.write(json.dumps({"jsonrpc": "2.0", "id": identifier, "method": method, "params": params or {}}) + "\n")
        proc.stdin.flush()
        return json.loads(proc.stdout.readline())

    try:
        initial = rpc(1, "initialize")
        listed = rpc(2, "tools/list")
        echoed = rpc(3, "tools/call", {"name": "echo_synthetic", "arguments": {"text": "synthetic"}})
        rejected = rpc(4, "tools/call", {"name": "shell", "arguments": {"command": "ls"}})
        names = [tool["name"] for tool in listed["result"]["tools"]]
        check(initial["result"]["protocolVersion"], "MCP initialize failed")
        check(names == ["echo_synthetic"], "MCP exposed an unexpected tool")
        check(echoed["result"]["content"][0]["text"] == "synthetic", "MCP echo failed")
        check(rejected["result"]["isError"] is True, "MCP shell tool was accepted")
    finally:
        if proc.stdin:
            proc.stdin.close()
        proc.terminate()
        proc.wait(timeout=5)
    return ["loopback REST, SSE replay, and synthetic MCP discovery passed"]


if __name__ == "__main__":
    import sys

    if len(sys.argv) > 1 and sys.argv[1] == "mcp":
        mcp_server()
