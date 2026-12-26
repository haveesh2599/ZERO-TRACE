"""Launch the local teaching lab and open the browser once the socket is ready."""
import os
from threading import Timer
import webbrowser

from werkzeug.serving import make_server

from app import app

if __name__ == "__main__":
    port = int(os.getenv("PORT", "5089"))
    url = f"http://127.0.0.1:{port}/"
    with make_server("127.0.0.1", port, app, threaded=True) as server:
        print(f"ZERO TRACE is running at {url}", flush=True)
        print("Keep this window open. Press Ctrl+C to stop.", flush=True)
        Timer(0.8, webbrowser.open, args=(url,)).start()
        server.serve_forever()
