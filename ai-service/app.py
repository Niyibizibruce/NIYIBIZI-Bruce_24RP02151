import json
import os
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from similarity_engine import compute_similarity

PORT = int(os.environ.get("AI_SERVICE_PORT", "8001"))
# Bind to localhost by default; containers set AI_SERVICE_HOST=0.0.0.0
HOST = os.environ.get("AI_SERVICE_HOST", "127.0.0.1")


def create_fastapi_app():
    from fastapi import FastAPI
    from pydantic import BaseModel

    app = FastAPI(title="FYP AI Duplicate Detection Service", version="1.0.0")

    class SimilarityRequest(BaseModel):
        target: dict
        candidates: list[dict]
        top_k: int = 5

    @app.get("/health")
    def health():
        return {"ok": True, "service": "fyp-ai-similarity"}

    @app.post("/api/v1/similarity/check")
    def check_similarity(payload: SimilarityRequest):
        return compute_similarity(payload.target, payload.candidates, payload.top_k)

    return app


class StdlibHandler(BaseHTTPRequestHandler):
    def _send_json(self, status: int, body: dict):
        raw = json.dumps(body).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(raw)))
        self.end_headers()
        self.wfile.write(raw)

    def do_GET(self):
        if self.path == "/health":
            self._send_json(200, {"ok": True, "service": "fyp-ai-similarity", "runtime": "stdlib"})
            return
        self._send_json(404, {"error": "Not found"})

    def do_POST(self):
        if self.path != "/api/v1/similarity/check":
            self._send_json(404, {"error": "Not found"})
            return
        length = int(self.headers.get("Content-Length", "0"))
        body = json.loads(self.rfile.read(length).decode("utf-8") or "{}")
        result = compute_similarity(
            body.get("target", {}),
            body.get("candidates", []),
            body.get("top_k", 5),
        )
        self._send_json(200, result)

    def log_message(self, format, *args):
        return


if __name__ == "__main__":
    try:
        import uvicorn

        app = create_fastapi_app()
        uvicorn.run(app, host=HOST, port=PORT)
    except ImportError:
        server = ThreadingHTTPServer((HOST, PORT), StdlibHandler)
        print(f"FYP AI Similarity Service (stdlib fallback) running on http://{HOST}:{PORT}")
        server.serve_forever()
