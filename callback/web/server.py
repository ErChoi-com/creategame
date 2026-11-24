#!/usr/bin/env python3
"""A local web server exposing simulation.session.Session as a small JSON API, and serving the
static front-end in callback/web/static/. Stdlib only (http.server) — no new dependency, matching
the project's zero-third-party-package convention (see callback/engine/README.md).

Same UI/engine boundary as simulation/cli.py: this file imports exactly one thing from the
engine (Session). Every hidden number the front-end shows the player is already a plain string
or number Session handed it — no formula, dataclass, or internal constant from actor/, rolodex/,
leverage/, life/, or world/ appears here or in static/app.js.

One Session instance per server process (a local, single-player game) held in memory — state
doesn't survive a restart. /api/call is a generic dispatcher (method name + args) rather than one
hand-written endpoint per Session method, restricted to Session's own public methods so it can't
reach arbitrary Python.

    python3 -m callback.web.server            # serves on http://localhost:8765
"""
from __future__ import annotations

import inspect
import json
import mimetypes
import os
import traceback
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

from callback.engine.simulation.session import Session

STATIC_DIR = Path(__file__).parent / "static"
PORT = int(os.environ.get("PORT", 8765))  # no external dependency on 8765 specifically

_session: Session | None = None
_last_seed: int | None = None


def _public_session_methods() -> dict[str, object]:
    return {
        name: member for name, member in inspect.getmembers(Session)
        if not name.startswith("_") and (inspect.isfunction(member) or isinstance(member, staticmethod))
    }


_ALLOWED_METHODS = _public_session_methods()


class Handler(BaseHTTPRequestHandler):
    protocol_version = "HTTP/1.1"

    def log_message(self, format, *args):  # noqa: A002 - stdlib signature
        pass  # a local single-player dev server doesn't need an access log on stdout

    def _send_json(self, payload, status: int = 200) -> None:
        body = json.dumps(payload).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        try:
            self.wfile.write(body)
        except (BrokenPipeError, ConnectionAbortedError):
            pass

    def _send_static(self, url_path: str) -> None:
        rel = url_path.lstrip("/") or "index.html"
        candidate = (STATIC_DIR / rel).resolve()
        if STATIC_DIR.resolve() not in candidate.parents and candidate != STATIC_DIR.resolve():
            self.send_error(403)
            return
        if not candidate.is_file():
            candidate = STATIC_DIR / "index.html"
        content_type = mimetypes.guess_type(str(candidate))[0] or "application/octet-stream"
        try:
            data = candidate.read_bytes()
        except OSError:
            self.send_error(404)
            return
        self.send_response(200)
        self.send_header("Content-Type", content_type)
        self.send_header("Content-Length", str(len(data)))
        self.end_headers()
        try:
            self.wfile.write(data)
        except (BrokenPipeError, ConnectionAbortedError):
            pass

    def do_GET(self) -> None:
        path = self.path.split("?", 1)[0]
        if path == "/api/state":
            return self._handle_state()
        self._send_static(path)

    def do_POST(self) -> None:
        path = self.path.split("?", 1)[0]
        length = int(self.headers.get("Content-Length", 0))
        raw = self.rfile.read(length) if length else b"{}"
        try:
            body = json.loads(raw or b"{}")
        except json.JSONDecodeError:
            return self._send_json({"error": "bad JSON body"}, 400)

        if path == "/api/new_game":
            return self._handle_new_game(body)
        if path == "/api/call":
            return self._handle_call(body)
        self._send_json({"error": f"no such endpoint: {path}"}, 404)

    def _handle_new_game(self, body: dict) -> None:
        global _session, _last_seed
        seed = body.get("seed")
        _session = Session(seed=seed)
        _last_seed = seed
        self._send_json({"ok": True, "seed": seed})

    def _handle_state(self) -> None:
        # "Active" has to mean a game the client can actually read. A Session exists from the
        # moment /api/new_game runs, but every status method reads state that start() creates —
        # reporting the unstarted one as active sent the client straight into hydrate() and nine
        # status calls came back 400.
        active = _session is not None and _session.has_started()
        self._send_json({"active": active, "seed": _last_seed})

    def _handle_call(self, body: dict) -> None:
        global _session
        if _session is None:
            return self._send_json({"error": "no active game — call /api/new_game first"}, 409)
        method_name = body.get("method")
        args = body.get("args", [])
        kwargs = body.get("kwargs", {})
        if not isinstance(method_name, str) or method_name not in _ALLOWED_METHODS:
            return self._send_json({"error": f"no such Session method: {method_name!r}"}, 400)
        try:
            method = getattr(_session, method_name)
            result = method(*args, **kwargs)
            self._send_json({"result": result})
        except Exception as exc:  # a bad call from a buggy front-end shouldn't kill the server
            traceback.print_exc()
            self._send_json({"error": str(exc), "type": type(exc).__name__}, 400)


def main() -> None:
    server = ThreadingHTTPServer(("127.0.0.1", PORT), Handler)
    print(f"Callback running at http://127.0.0.1:{PORT}")
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        pass
    finally:
        server.server_close()


if __name__ == "__main__":
    main()
