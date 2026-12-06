#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""汴京图志·东京梦华 —— 本地/局域网网页版启动脚本。

用法:
    python serve.py              # 默认 5288, 自动打开浏览器
    python serve.py --port 6000  # 指定起始端口
    python serve.py --no-open    # 只启动, 不开浏览器
"""

import argparse
import http.server
import os
import socket
import sys
import threading
import urllib.request
import webbrowser

ENTRY = "little-town-3d.html"
MAX_PORT_TRIES = 20


def lan_ip():
    try:
        s = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
        s.connect(("8.8.8.8", 80))
        ip = s.getsockname()[0]
        s.close()
        return ip
    except OSError:
        return "127.0.0.1"


def port_busy(port):
    with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as s:
        return s.connect_ex(("127.0.0.1", port)) == 0


def served_by_us(port):
    url = "http://127.0.0.1:%d/%s" % (port, ENTRY)
    try:
        with urllib.request.urlopen(url, timeout=0.6) as resp:
            return resp.status == 200 and url
    except (urllib.error.URLError, OSError, ValueError):
        return None


class Handler(http.server.SimpleHTTPRequestHandler):
    def do_GET(self):
        if self.path in ("/", "/index.html"):
            self.send_response(302)
            self.send_header("Location", "/" + ENTRY)
            self.end_headers()
            return
        return super().do_GET()

    def log_message(self, fmt, *args):
        sys.stderr.write("[web] %s\n" % (fmt % args))


class WebServer(http.server.ThreadingHTTPServer):
    def handle_error(self, request, client_address):
        exc = sys.exc_info()[1]
        if isinstance(exc, (ConnectionAbortedError, ConnectionResetError, BrokenPipeError)):
            return
        super().handle_error(request, client_address)

def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--port", type=int, default=5288)
    parser.add_argument("--no-open", action="store_true")
    args = parser.parse_args()

    here = os.path.dirname(os.path.abspath(__file__))
    root = os.path.join(here, "dist-lite")
    if not os.path.isfile(os.path.join(root, ENTRY)):
        sys.exit("找不到 dist-lite/%s, 请先运行 npm run build:share" % ENTRY)

    port = args.port
    for _ in range(MAX_PORT_TRIES):
        if not port_busy(port):
            break
        running = served_by_us(port)
        if running:
            print("网页版已在运行: %s" % running)
            print("  局域网: http://%s:%d/%s" % (lan_ip(), port, ENTRY))
            if not args.no_open:
                webbrowser.open(running)
            return
        port += 1
    else:
        sys.exit("没有可用端口")

    os.chdir(root)
    server = WebServer(("0.0.0.0", port), Handler)
    url_local = "http://127.0.0.1:%d/%s" % (port, ENTRY)
    url_lan = "http://%s:%d/%s" % (lan_ip(), port, ENTRY)

    print("汴京图志·东京梦华 网页版已启动")
    print("  本机:   %s" % url_local)
    print("  局域网: %s" % url_lan)
    print("  资源目录: %s" % root)
    print("按 Ctrl+C 停止服务")

    if not args.no_open:
        threading.Timer(1.0, lambda: webbrowser.open(url_local)).start()

    try:
        server.serve_forever()
    except KeyboardInterrupt:
        print("\n已停止")
    finally:
        server.server_close()


if __name__ == "__main__":
    main()
