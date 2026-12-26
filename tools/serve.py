"""Loopback-only classroom server. Do not expose the GPU endpoint on a public host."""
import argparse
import json
import os
from pathlib import Path
import secrets
import subprocess
import sys
import threading
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import urlparse

from scenarios import ROOT, read, scenario

BASE = read(ROOT / "tools/reference.json")


class Agent:
    def __init__(self, runtime, model, workers):
        self.runtime, self.model, self.workers = runtime, model, workers
        self.lock = threading.Lock()
        self.latest = None
        if runtime:
            if not (model / "config.json").is_file():
                raise ValueError("Missing local Qwen2.5-14B-Instruct")
            if read(runtime / "runtime_manifest.json")["active"] != BASE["weights"]:
                raise ValueError("Expected the two classroom adapters")
            subprocess.run([sys.executable, "-B", "natural_control/run_language.py", "--check"],
                           cwd=runtime, check=True)
            version = subprocess.check_output([os.getenv("MIX_SUMO", "sumo"), "--version"], text=True)
            if "1.29.0" not in version.splitlines()[0]:
                raise ValueError("Expected SUMO 1.29.0")

    def submit(self, text):
        if not self.runtime:
            return 503, {"error": "当前为回放模式。"}
        if not isinstance(text, str) or not 1 <= len(text.strip()) <= 128 or any(
                c in text for c in ("\0", "\n", "\r", "<|", "|>")):
            return 400, {"error": "请用 1 至 128 个字描述配时目标。"}
        with self.lock:
            if self.latest and self.latest["state"] == "running":
                return 409, {"error": "GPU 正在试算，完成后可再提交。"}
            name = "web_" + secrets.token_hex(12)
            self.latest = {"id": name, "state": "running"}
            threading.Thread(target=self.run, args=(name, text.strip()), daemon=True).start()
            return 202, dict(self.latest)

    def run(self, name, text):
        command = [sys.executable, "-Bu", "natural_control/run_language.py", "--day", "Wed",
                   "--seed", "128001", "--base", str(self.model), "--name", name,
                   "--workers", str(self.workers), "--text=" + text]
        try:
            subprocess.run(command, cwd=self.runtime, check=True, timeout=1800)
            path = self.runtime / "results" / name / "128001"
            info = read(path / "instructions.json")
            if info["weights"] != BASE["weights"] or info["day"] != "Wed" or info["seed"] != 128001:
                raise ValueError("Unexpected run settings")
            output = scenario(path / "custom", "live", BASE, os.getenv("MIX_SUMO", "sumo"))
            result = {"state": "done", "result": output}
        except Exception as exc:
            print("Run failed", name, type(exc).__name__, file=sys.stderr, flush=True)
            result = {"state": "failed", "error": "本次试算未完成。请核对指令和服务器日志，或切回离线回放。"}
        with self.lock:
            self.latest = {"id": name, **result}


class Web(BaseHTTPRequestHandler):
    def reply(self, status, value):
        html = isinstance(value, bytes)
        b = value if html else json.dumps(value, ensure_ascii=False).encode()
        self.send_response(status)
        self.send_header("Content-Type", ("text/html" if html else "application/json") + "; charset=utf-8")
        self.send_header("Content-Length", str(len(b)))
        self.send_header("Cache-Control", "no-store")
        self.send_header("X-Content-Type-Options", "nosniff")
        self.send_header("X-Frame-Options", "DENY")
        self.end_headers()
        self.wfile.write(b)

    def local(self):
        host = self.headers.get("Host", "")
        return (host.split(":")[0] in ("127.0.0.1", "localhost") and
                self.headers.get("Origin", "http://" + host) == "http://" + host)

    def do_GET(self):
        if not self.local():
            return self.reply(403, {})
        path = urlparse(self.path).path
        if path in ("/", "/index.html"):
            return self.reply(200, self.server.page)
        agent = self.server.agent
        if path == "/api/status":
            return self.reply(200, {"live": bool(agent.runtime)})
        with agent.lock:
            job = agent.latest
        if job and path == "/api/jobs/" + job["id"]:
            return self.reply(200, job)
        self.reply(404, {})

    def do_POST(self):
        if not self.local() or self.headers.get("X-StoneLeaf") != "1":
            return self.reply(403, {})
        if self.path != "/api/jobs" or self.headers.get_content_type() != "application/json":
            return self.reply(400, {})
        try:
            size = int(self.headers.get("Content-Length", 0))
            if not 0 < size <= 2048:
                return self.reply(413, {})
            data = json.loads(self.rfile.read(size))
            if not isinstance(data, dict) or set(data) != {"text"}:
                return self.reply(400, {})
            self.reply(*self.server.agent.submit(data["text"]))
        except (ValueError, UnicodeError):
            self.reply(400, {})


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--page", type=Path, default=ROOT / "dist/StoneLeaf.html")
    parser.add_argument("--runtime", type=Path, help="Unpacked signal14 directory")
    parser.add_argument("--base", type=Path, help="Local Qwen2.5-14B-Instruct")
    parser.add_argument("--workers", type=int, default=6, choices=range(1, 23))
    parser.add_argument("--port", type=int, default=4173)
    args = parser.parse_args()
    if bool(args.runtime) != bool(args.base):
        parser.error("Set both --runtime and --base for live mode")
    with ThreadingHTTPServer(("127.0.0.1", args.port), Web) as http:
        http.page = args.page.read_bytes()
        http.agent = Agent(args.runtime and args.runtime.resolve(), args.base and args.base.resolve(), args.workers)
        print(f"StoneLeaf http://127.0.0.1:{http.server_port}  live={bool(args.runtime)}", flush=True)
        http.serve_forever()


if __name__ == "__main__":
    main()
