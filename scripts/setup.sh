#!/bin/bash
# Development setup (contributors only; users just run `pip install phase-diversity-app`)
#
# - Python virtual environment in .venv with the app installed in editable mode
#   (`pip install -e .`) and the phase-diversity core
# - Node dependencies, and a first build of the frontend into the Python package
set -e

PROJECT_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$PROJECT_ROOT"

PYTHON_BIN="${PYTHON:-python3}"
if ! "$PYTHON_BIN" -c 'import sys; sys.exit(0 if sys.version_info >= (3, 11) else 1)'; then
    echo "❌ Python >= 3.11 required; found $("$PYTHON_BIN" --version 2>&1)."
    echo "   Set PYTHON=/path/to/python3 and re-run."
    exit 1
fi

echo "🐍 Python environment (.venv)..."
[ -d .venv ] || "$PYTHON_BIN" -m venv .venv
source .venv/bin/activate
pip install --upgrade pip

# The core: PHASE_DIVERSITY_CORE can point to a local clone of Eric's repository
# (installed editable, to try unreleased changes); otherwise the released package,
# installed from PyPI as a dependency of the app.
# The clone goes last: installing the app would replace it with the version it pins
# (pip then reports a version conflict if the clone's number differs: expected).
pip install -e .
if [ -n "$PHASE_DIVERSITY_CORE" ]; then
    pip install -e "$PHASE_DIVERSITY_CORE"
fi
python -c "from phase_diversity_app.core_loader import div, core_version; print('   Core OK:', core_version(), div.__file__)"

echo "⚛️  Node dependencies and frontend build..."
cd frontend
npm ci
npm run build
cd ..

echo ""
echo "✅ Setup complete."
echo "   Development servers (hot reload): ./scripts/dev.sh  → http://localhost:5173"
echo "   As users run it (built frontend): .venv/bin/phase-diversity-app"
