import os, re, time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import urlparse, parse_qs
import threading

FX = os.environ.get("FX", "/tmp/fx")
SEEN = {}

class H(BaseHTTPRequestHandler):
    protocol_version = "HTTP/1.1"
    def log_message(self, *a): pass
    def _cors(self):
        self.send_header("Access-Control-Allow-Origin", "*")
        self.send_header("Access-Control-Allow-Headers", "range")
        self.send_header("Access-Control-Expose-Headers", "content-length, content-range, accept-ranges")
    def do_OPTIONS(self):
        self.send_response(204); self._cors(); self.send_header("Content-Length", "0"); self.end_headers()
    def do_GET(self):
        u = urlparse(self.path); q = parse_qs(u.query)
        name = os.path.basename(u.path)
        path = os.path.join(FX, name)
        if not os.path.exists(path):
            self.send_response(404); self._cors(); self.send_header("Content-Length", "0"); self.end_headers(); return
        if "flaky" in q:
            k = q["flaky"][0]
            SEEN[k] = SEEN.get(k, 0) + 1
            if SEEN[k] == 1:
                self.send_response(403); self._cors(); self.send_header("Content-Length", "0"); self.end_headers(); return
        data = open(path, "rb").read()
        rng = self.headers.get("Range")
        status = 200; a = 0; b = len(data) - 1
        if rng:
            m = re.match(r"bytes=(\d+)-(\d*)", rng)
            a = int(m.group(1)); b = min(int(m.group(2)) if m.group(2) else len(data) - 1, len(data) - 1)
            status = 206
        body = data[a:b + 1]
        self.send_response(status)
        ctype = {"mp3": "audio/mpeg", "flac": "audio/flac", "wav": "audio/wav", "ogg": "audio/ogg"}.get(name.rsplit(".", 1)[-1], "application/octet-stream")
        self.send_header("Content-Type", ctype); self.send_header("Accept-Ranges", "bytes")
        if status == 206: self.send_header("Content-Range", f"bytes {a}-{b}/{len(data)}")
        self.send_header("Content-Length", str(len(body))); self._cors(); self.end_headers()
        try:
            slow = float(q["slow"][0]) * 1000 if "slow" in q else 0
            if slow:
                for i in range(0, len(body), 1024):
                    self.wfile.write(body[i:i + 1024]); self.wfile.flush(); time.sleep(1024 / slow)
            else:
                self.wfile.write(body)
        except Exception:
            pass


def start(port=8898):
    srv = ThreadingHTTPServer(("127.0.0.1", port), H)
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    return srv
