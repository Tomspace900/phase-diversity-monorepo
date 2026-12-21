#!/bin/bash
# Development servers with hot reload: FastAPI (port 8000) + Vite (port 5173).
# Open http://localhost:5173 (Vite proxies /api, /ws and /docs to the backend).
set -e

PROJECT_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$PROJECT_ROOT"

if [ ! -d .venv ] || [ ! -d frontend/node_modules ]; then
    echo "❌ Dependencies not installed. Run ./scripts/setup.sh first."
    exit 1
fi
source .venv/bin/activate

PYTHONUNBUFFERED=1 uvicorn phase_diversity_app.main:app --reload --reload-dir backend \
    --host 127.0.0.1 --port 8000 &
BACKEND_PID=$!

(cd frontend && npm run dev) &
FRONTEND_PID=$!

echo "Backend:  http://localhost:8000 (API docs: /docs)"
echo "Frontend: http://localhost:5173"
echo "Press Ctrl+C to stop both."

cleanup() {
    kill $BACKEND_PID $FRONTEND_PID 2>/dev/null || true
    exit 0
}
trap cleanup INT TERM
wait
