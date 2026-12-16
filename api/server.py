"""Local-only static web server and optional GLM API for RE:MARKET."""
from __future__ import annotations

import argparse
import json
import os
import sys
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import urlparse

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))

from api.glm_client import GLMError
from api.service import recommend
from api.validation import ValidationError

DOCS = ROOT / "docs"
MAX_BODY = 16 * 1024


class Handler(SimpleHTTPRequestHandler):
    server_version = "REMARKET/2.0.0"

    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=str(DOCS), **kwargs)

    def end_headers(self):
        self.send_header("X-Content-Type-Options", "nosniff")
        self.send_header("Referrer-Policy", "strict-origin-when-cross-origin")
        self.send_header("Permissions-Policy", "camera=(), microphone=(), geolocation=()")
        self.send_header("Content-Security-Policy", "default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; connect-src 'self'; base-uri 'self'; form-action 'self'")
        super().end_headers()

    def _json(self, status: int, payload: dict):
        body = json.dumps(payload, ensure_ascii=False).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        self.wfile.write(body)

    def do_GET(self):
        if urlparse(self.path).path == "/api/status":
            self._json(200, {
                "llm": bool(os.getenv("ZHIPU_API_KEY", "").strip()),
                "model": os.getenv("ZHIPU_MODEL", "glm-4-flash"),
                "retrieval_configured": bool(os.getenv("CHROMA_PERSIST_DIR")),
            })
            return
        if urlparse(self.path).path == "/":
            self.path = "/index.html"
        super().do_GET()

    def do_POST(self):
        if urlparse(self.path).path != "/api/recommend":
            self._json(404, {"error": "Not found"})
            return
        try:
            length = int(self.headers.get("Content-Length", "0"))
        except ValueError:
            self._json(400, {"error": "Invalid Content-Length"})
            return
        if length <= 0 or length > MAX_BODY:
            self._json(413, {"error": "Request body must be between 1 byte and 16 KB"})
            return
        try:
            payload = json.loads(self.rfile.read(length).decode("utf-8"))
            if not isinstance(payload, dict):
                raise ValueError("JSON body must be an object")
            result = recommend(payload.get("query", ""))
            self._json(200, result)
        except (UnicodeDecodeError, json.JSONDecodeError, ValueError, ValidationError) as exc:
            self._json(400, {"error": str(exc)[:500]})
        except GLMError as exc:
            self._json(502, {"error": str(exc)[:500]})
        except Exception as exc:
            self.log_error("request failed: %s", exc)
            self._json(500, {"error": "服务端处理失败，请查看本地终端日志。"})


def main():
    parser = argparse.ArgumentParser(description="Run RE:MARKET local demo and optional GLM API")
    parser.add_argument("--host", default=os.getenv("REMARKET_HOST", "127.0.0.1"))
    parser.add_argument("--port", type=int, default=int(os.getenv("PORT", "8501")))
    args = parser.parse_args()
    if args.host not in ("127.0.0.1", "localhost", "::1"):
        print("WARNING: server is exposed beyond localhost. Do not expose a development API key to the public internet.")
    server = ThreadingHTTPServer((args.host, args.port), Handler)
    print(f"RE:MARKET running at http://{args.host}:{args.port}")
    print("GLM mode: enabled" if os.getenv("ZHIPU_API_KEY") else "GLM mode: disabled (rule demo only)")
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        print("\nShutting down...")
    finally:
        server.server_close()


if __name__ == "__main__":
    main()
