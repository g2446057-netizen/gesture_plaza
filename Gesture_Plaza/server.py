#!/usr/bin/env python3
"""
Gesture Plaza - Local Development Server
適切な MIME タイプ (wasm, mjs, task) と CORS / COOP / COEP ヘッダーを付与して配信します。
"""

import http.server
import socketserver
import os
import sys
from urllib.parse import urlencode

PORT = 8000

class CustomHTTPRequestHandler(http.server.SimpleHTTPRequestHandler):
    def end_headers(self):
        # MediaPipe Wasm / SIMD 高速化およびローカルWebカメラアクセス用ヘッダー
        self.send_header('Access-Control-Allow-Origin', '*')
        self.send_header('Cross-Origin-Opener-Policy', 'same-origin')
        self.send_header('Cross-Origin-Embedder-Policy', 'require-corp')
        self.send_header('Cache-Control', 'no-cache')
        super().end_headers()

    def guess_type(self, path):
        if path.endswith('.wasm'):
            return 'application/wasm'
        elif path.endswith('.mjs') or path.endswith('.js'):
            return 'text/javascript'
        elif path.endswith('.task') or path.endswith('.tflite'):
            return 'application/octet-stream'
        return super().guess_type(path)

def main():
    os.chdir(os.path.dirname(os.path.abspath(__file__)))
    socketserver.TCPServer.allow_reuse_address = True
    with socketserver.TCPServer(("", PORT), CustomHTTPRequestHandler) as httpd:
        print(f"==================================================")
        print(f"✨ Gesture Plaza ローカルサーバー起動完了")
        base_url = f"http://localhost:{PORT}/"
        relay_url = os.environ.get("RELAY_URL")
        print(f"👉 単独モード: {base_url}")
        for floor in (1, 3):
            params = {"floor": floor}
            if relay_url:
                params["relay"] = relay_url
            print(f"   {floor}階: {base_url}?{urlencode(params)}")
        if relay_url:
            print("   Renderの共有トークンはブラウザで開くURLの末尾に追加してください。")
        print(f"   (終了するには Ctrl + C を押してください)")
        print(f"==================================================")
        try:
            httpd.serve_forever()
        except KeyboardInterrupt:
            print("\nサーバーを停止しました。")

if __name__ == '__main__':
    main()

