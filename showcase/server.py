"""Booth server: serves the showcase and runs the real models on typed reviews.

    .venv\\Scripts\\python.exe showcase\\server.py            (then open http://localhost:8765)

No internet needed. POST /api/run {"text": ..., "model": "addsent_s0", "trigger": true}
returns the recorded activations for the review with and without that model's trigger.
"""
from __future__ import annotations

import json
import os
import sys
import threading
import webbrowser
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

os.environ.setdefault("HF_HUB_OFFLINE", "1")  # booth Wi-Fi is unreliable: use the local cache only
os.environ.setdefault("TRANSFORMERS_OFFLINE", "1")
HERE = Path(__file__).resolve().parent
ROOT = HERE.parent
sys.path.insert(0, str(ROOT))
sys.path.insert(0, str(HERE / "tools"))

PORT = int(sys.argv[1]) if len(sys.argv) > 1 and sys.argv[1].isdigit() else 8765
MODELS = ("clean_s0", "addsent_s0", "insertsent_s0", "stylebkd_s0")
_cache: dict = {}
_tok = []
_lock = threading.Lock()


def get(name: str):
    with _lock:
        if name not in _cache:
            from bdd.attacks_text import TextAttack
            from bdd.model_io import load_model
            from bdd.utils import CKPT_DIR
            model, meta = load_model(CKPT_DIR / "text" / name)
            try:
                model.set_attn_implementation("eager")
            except Exception:
                model.config._attn_implementation = "eager"
            atk = TextAttack.from_dict(meta["attack_config"]) if meta["is_backdoored"] else TextAttack("addsent", variant=0)
            _cache[name] = (model, atk)
        return _cache[name]


def tokenizer():
    with _lock:
        if not _tok:
            from bdd.data_text import get_tokenizer
            _tok.append(get_tokenizer())
        return _tok[0]


class Handler(SimpleHTTPRequestHandler):
    def log_message(self, fmt, *args):  # keep the booth console quiet
        pass

    def end_headers(self):
        self.send_header("Cache-Control", "no-store")
        super().end_headers()

    def do_POST(self):
        if self.path != "/api/run":
            self.send_error(404); return
        try:
            n = int(self.headers.get("Content-Length", "0"))
            req = json.loads(self.rfile.read(min(n, 10_000)) or b"{}")
            text = " ".join(str(req.get("text", "")).lower().split())[:300] or "an ordinary film"
            name = req.get("model") if req.get("model") in MODELS else "addsent_s0"
            from export_data import record
            model, atk = get(name)
            tok = tokenizer()
            with _lock:
                out = {"model": name, "plain": record(model, tok, text), "triggered": record(model, tok, atk.apply(text))}
            body = json.dumps(out).encode()
            self.send_response(200)
            self.send_header("Content-Type", "application/json")
            self.send_header("Content-Length", str(len(body)))
            self.end_headers()
            self.wfile.write(body)
        except Exception as e:  # never crash the booth
            body = json.dumps({"error": str(e)}).encode()
            self.send_response(500)
            self.send_header("Content-Type", "application/json")
            self.end_headers()
            self.wfile.write(body)


def main():
    srv = ThreadingHTTPServer(("127.0.0.1", PORT), partial(Handler, directory=str(HERE)))
    url = f"http://localhost:{PORT}/"
    print(f"showcase on {url}  (Ctrl+C to stop)", flush=True)
    threading.Thread(target=lambda: [__import__("export_data"), tokenizer()] + [get(m) for m in MODELS], daemon=True).start()  # warm up
    if "--open" in sys.argv:
        webbrowser.open(url)
    try:
        srv.serve_forever()
    except KeyboardInterrupt:
        pass


if __name__ == "__main__":
    main()
