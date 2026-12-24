"""RIPTIDE demo server. Needs only Python 3.

    python server.py          this computer only
    python server.py --lan    phones on the same Wi-Fi can join by scanning the QR code

Only this computer can send alerts; phones can only listen.
"""
import argparse, json, queue, socket, threading
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

clients, lock, last = {}, threading.Lock(), {"type": "clear"}
ROLES = {"tourist", "lifeguard", "pole"}


def lan_ip():
    with socket.socket(socket.AF_INET, socket.SOCK_DGRAM) as s:
        try:
            s.connect(("192.0.2.1", 9))  # no packet is sent; this only picks the network interface
            return s.getsockname()[0]
        except OSError:
            return None


class Handler(SimpleHTTPRequestHandler):
    lan = False

    def log_message(self, *a):
        pass

    def end_headers(self):
        self.send_header("Cache-Control", "no-store")
        super().end_headers()

    def _json(self, obj, code=200):
        body = json.dumps(obj).encode()
        self.send_response(code)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def do_GET(self):
        path, _, query = self.path.partition("?")
        if path == "/api/info":
            with lock:
                roles = list(clients.values())
            ip = lan_ip() if self.lan else None
            return self._json({"phone": f"http://{ip}:{self.server.server_port}/phone.html" if ip else None,
                               "connected": {r: roles.count(r) for r in ROLES}})
        if path == "/api/state":  # simple polling endpoint, handy for a microcontroller
            return self._json(last)
        if path == "/api/events":
            return self._events(query.removeprefix("role="))
        super().do_GET()

    def _events(self, role):
        q = queue.Queue(maxsize=50)
        with lock:
            if len(clients) >= 200:
                return self._json({"error": "full"}, 503)
            clients[q] = role if role in ROLES else "tourist"
            q.put(last)
        try:
            self.send_response(200)
            self.send_header("Content-Type", "text/event-stream")
            self.end_headers()
            while True:
                try:
                    msg = "data: " + json.dumps(q.get(timeout=5)) + "\n\n"
                except queue.Empty:
                    msg = ": still here\n\n"
                self.wfile.write(msg.encode())
                self.wfile.flush()
        except OSError:
            pass
        finally:
            with lock:
                clients.pop(q, None)

    def do_POST(self):
        global last
        # Only the console on this computer may raise alerts, and only from a page this server served.
        origin = self.headers.get("Origin", "")
        same = origin.split("://")[-1] == self.headers.get("Host")
        if self.path != "/api/alert" or self.client_address[0] != "127.0.0.1" or not same:
            return self._json({"error": "not allowed"}, 403)
        try:
            size = int(self.headers.get("Content-Length", 0))
            if not 0 < size <= 4096:
                raise ValueError
            msg = json.loads(self.rfile.read(size))
            if not isinstance(msg, dict):
                raise ValueError
        except ValueError:
            return self._json({"error": "bad request"}, 400)
        with lock:
            last = msg
            for q in clients:
                try:
                    q.put_nowait(msg)
                except queue.Full:
                    pass
        self._json({"sent": len(clients)})


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("--lan", action="store_true", help="let phones on the same Wi-Fi join")
    ap.add_argument("--port", type=int, default=8791)
    a = ap.parse_args()
    Handler.lan = a.lan
    srv = ThreadingHTTPServer(("0.0.0.0" if a.lan else "127.0.0.1", a.port),
                              partial(Handler, directory=str(Path(__file__).parent)))
    srv.daemon_threads = True
    print(f"Console:  http://localhost:{a.port}", flush=True)
    if a.lan:
        print(f"Phones:   http://{lan_ip()}:{a.port}/phone.html", flush=True)
    try:
        srv.serve_forever()
    except KeyboardInterrupt:
        pass
