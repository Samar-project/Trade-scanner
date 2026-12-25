"""Run on your computer:  python live.py   then open http://localhost:8000
Serves the site and passes read-only market-data requests to Upstox. Stores nothing."""
import http.server, os, urllib.error, urllib.request, webbrowser

ROOT = os.path.dirname(os.path.abspath(__file__))
API = os.environ.get("UPSTOX_API", "https://api.upstox.com")
INSTRUMENTS = "https://assets.upstox.com/market-quote/instruments/exchange/NSE.json.gz"
ALLOWED = ("/v3/historical-candle/", "/v3/market-quote/ltp")
FILES = {"/": "index.html", **{"/" + f: f for f in ("index.html", "styles.css", "app.js", "engine.js", "data.js", "live.js")}}
TYPES = {"html": "text/html", "css": "text/css", "js": "text/javascript"}
PORT = int(os.environ.get("PORT", "8000"))


class Handler(http.server.BaseHTTPRequestHandler):
    def log_message(self, *args):
        pass

    def reply(self, code, body, kind="application/json"):
        self.send_response(code)
        self.send_header("Content-Type", kind)
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        self.wfile.write(body)

    def forward(self, url, headers):
        try:
            req = urllib.request.Request(url, headers={"User-Agent": "smc-scanner/1.0", **headers})
            with urllib.request.urlopen(req, timeout=30) as res:
                self.reply(200, res.read())
        except urllib.error.HTTPError as err:
            print("Upstox error", err.code)
            self.reply(err.code, err.read())
        except OSError as err:
            print("Network error:", err)
            self.reply(502, b'{"status":"error"}')

    def do_GET(self):
        # only answer pages opened from this computer
        if self.headers.get("Host") not in (f"localhost:{PORT}", f"127.0.0.1:{PORT}"):
            return self.reply(403, b"{}")
        path = self.path.split("?")[0]
        if path in FILES:
            with open(os.path.join(ROOT, FILES[path]), "rb") as f:
                return self.reply(200, f.read(), TYPES[FILES[path].rsplit(".", 1)[1]] + "; charset=utf-8")
        if path == "/instruments.json.gz":
            return self.forward(INSTRUMENTS, {})
        if self.path.startswith("/upstox/"):
            rest = self.path[len("/upstox"):]
            if rest.startswith(ALLOWED) and ".." not in rest:
                return self.forward(API + rest, {"Accept": "application/json", "Authorization": self.headers.get("Authorization", "")})
        self.reply(404, b"{}")


if __name__ == "__main__":
    server = http.server.ThreadingHTTPServer(("127.0.0.1", PORT), Handler)
    print(f"Open http://localhost:{PORT}  (Ctrl+C to stop)")
    if not os.environ.get("NO_BROWSER"):
        webbrowser.open(f"http://localhost:{PORT}")
    server.serve_forever()
