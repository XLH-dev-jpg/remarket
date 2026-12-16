import http.client
import json
import os
import threading
import unittest
from http.server import ThreadingHTTPServer
from unittest.mock import patch

from api.server import Handler, MAX_BODY


class QuietThreadingHTTPServer(ThreadingHTTPServer):
    daemon_threads = True


class ServerTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.server = QuietThreadingHTTPServer(("127.0.0.1", 0), Handler)
        cls.thread = threading.Thread(target=cls.server.serve_forever, daemon=True)
        cls.thread.start()
        cls.host, cls.port = cls.server.server_address

    @classmethod
    def tearDownClass(cls):
        cls.server.shutdown()
        cls.server.server_close()
        cls.thread.join(timeout=2)

    def request(self, method, path, body=None, headers=None):
        connection = http.client.HTTPConnection(self.host, self.port, timeout=3)
        connection.request(method, path, body=body, headers=headers or {})
        response = connection.getresponse()
        result = response.status, dict(response.getheaders()), response.read()
        connection.close()
        return result

    def test_api_status_does_not_disclose_secret(self):
        with patch.dict(os.environ, {"ZHIPU_API_KEY": ""}):
            status, headers, body = self.request("GET", "/api/status")
        payload = json.loads(body)
        self.assertEqual(status, 200)
        self.assertFalse(payload["llm"])
        self.assertEqual(set(payload), {"llm", "model", "retrieval_configured"})
        self.assertNotIn("ZHIPU_API_KEY", body.decode("utf-8"))
        self.assertEqual(headers.get("Cache-Control"), "no-store")

    def test_security_headers_are_present_on_static_page(self):
        status, headers, body = self.request("GET", "/")
        self.assertEqual(status, 200)
        self.assertIn(b"RE:MARKET", body)
        self.assertEqual(headers.get("X-Content-Type-Options"), "nosniff")
        self.assertIn("Content-Security-Policy", headers)
        self.assertIn("Referrer-Policy", headers)

    def test_unknown_api_route_returns_404(self):
        status, _, body = self.request("POST", "/api/not-a-route", body=b"{}")
        self.assertEqual(status, 404)
        self.assertIn(b"Not found", body)

    def test_invalid_json_is_rejected_without_model_call(self):
        status, _, body = self.request(
            "POST", "/api/recommend", body=b"{invalid",
            headers={"Content-Type": "application/json"}
        )
        self.assertEqual(status, 400)
        self.assertIn(b"error", body)

    def test_oversized_body_is_rejected(self):
        status, _, body = self.request(
            "POST", "/api/recommend", body=b"x" * (MAX_BODY + 1),
            headers={"Content-Type": "application/json"}
        )
        self.assertEqual(status, 413)
        self.assertIn(b"16 KB", body)


if __name__ == "__main__":
    unittest.main()
