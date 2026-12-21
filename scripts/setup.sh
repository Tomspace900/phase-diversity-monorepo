#!/bin/bash
# Installation script for Phase Diversity project

set -e  # Exit on error

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"

echo "🔧 Setting up Phase Diversity project..."
echo ""

PROJECT_ROOT="$(dirname "$SCRIPT_DIR")"

# Step 1: Core submodule (used unmodified, see backend/app/core_loader.py)
echo "🔧 Step 1/3: Checking core submodule..."
pushd "$PROJECT_ROOT/backend" > /dev/null
SKIP_PIP_INSTALL=1 ./build.sh
popd > /dev/null
echo ""

# Step 2: Backend (Python)
echo "📦 Step 2/3: Installing Python dependencies..."
cd backend

## Option 1: venv (default, uncommented)
echo "   Using Python venv..."
PYTHON_BIN="${PYTHON:-python3}"
if ! "$PYTHON_BIN" -c 'import sys; sys.exit(0 if sys.version_info >= (3, 11) else 1)'; then
    echo "❌ Python >= 3.11 required (3.13 recommended); found $("$PYTHON_BIN" --version 2>&1)."
    echo "   Set PYTHON=/path/to/python3.13 and re-run."
    exit 1
fi
if [ ! -d venv ]; then
    "$PYTHON_BIN" -m venv venv
fi
source venv/bin/activate
pip install --upgrade pip
pip install -r requirements.txt
# Smoke check: the unmodified core imports through the loader
python -c "from app.core_loader import div; print('   Core import OK:', div.__file__)"

## Option 2: conda (commented out - uncomment if you prefer conda)
# echo "   Using conda environment..."
# conda create -n phase-diversity python=3.13 -y
# conda activate phase-diversity
# pip install -r requirements.txt

cd ..
echo "✅ Backend dependencies installed"
echo ""

# Step 3: Frontend (Node)
echo "📦 Step 3/3: Installing Node dependencies..."
cd frontend
npm ci
cd ..
echo "✅ Frontend dependencies installed"
echo ""

echo "✅ Setup complete!"
echo ""
echo "Next steps:"
echo "  1. Run './scripts/dev.sh' to start development servers"
echo "  2. Open http://localhost:5173 in your browser"
