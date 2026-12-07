#!/usr/bin/env python3
"""Local dev server: serves the app with caching turned off, so every reload picks up your edits.

    python3 tools/serve.py            # http://localhost:5173
    python3 tools/serve.py 8080

The service worker is not registered on localhost, so nothing else caches either.
"""
import functools
import http.server
import os
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))


class NoCache(http.server.SimpleHTTPRequestHandler):
    extensions_map = {**http.server.SimpleHTTPRequestHandler.extensions_map, ".mjs": "text/javascript", ".js": "text/javascript", ".webmanifest": "application/manifest+json"}

    def end_headers(self):
        self.send_header("Cache-Control", "no-store")
        super().end_headers()


if __name__ == "__main__":
    port = int(sys.argv[1]) if len(sys.argv) > 1 else 5173
    handler = functools.partial(NoCache, directory=ROOT)
    with http.server.ThreadingHTTPServer(("127.0.0.1", port), handler) as httpd:
        print(f"Open Fitness Coach on http://localhost:{port}")
        httpd.serve_forever()
