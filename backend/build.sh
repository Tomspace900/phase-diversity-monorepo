#!/bin/bash
# Build script for the phase-diversity backend.
#
# The core (git submodule app/core, Eric Gendron's algorithm) is used UNMODIFIED:
# app/core_loader.py adds it to sys.path and selects the Agg matplotlib backend.
# This script only checks the submodule and installs the Python dependencies.
# It can be run standalone (backend-only) or from scripts/setup.sh
# (SKIP_PIP_INSTALL=1: setup.sh installs into its own venv).

set -e  # Exit on error

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
CORE_DIR="$SCRIPT_DIR/app/core"
TARGET_FILE="$CORE_DIR/diversity.py"

echo "==> Checking core submodule..."

if [ ! -f "$TARGET_FILE" ]; then
    # An empty directory is what a clone without --recurse-submodules leaves
    if git -C "$SCRIPT_DIR" rev-parse --git-dir > /dev/null 2>&1; then
        echo "   Core submodule not checked out: running git submodule update --init"
        git -C "$SCRIPT_DIR/.." submodule update --init --recursive
    fi
fi

if [ ! -f "$TARGET_FILE" ]; then
    echo "❌ Error: diversity.py not found at $TARGET_FILE"
    echo "   Run: git submodule update --init --recursive"
    exit 1
fi

# Older versions of this script patched diversity.py in place with sed
# (relative imports + matplotlib Agg). The loader needs the upstream file:
# restore it, but only if the local diff is exactly that old patch.
if grep -q '^from \. import zernike as zer$' "$TARGET_FILE" \
    && git -C "$CORE_DIR" rev-parse --git-dir > /dev/null 2>&1; then
    EXPECTED="$(git -C "$CORE_DIR" show HEAD:diversity.py | sed \
        -e 's/^import zernike as zer$/from . import zernike as zer/' \
        -e 's/^from lmfit_thiebaut import lmfit$/from .lmfit_thiebaut import lmfit/' \
        -e 's/^from utilib import /from .utilib import /' \
        -e 's/^import elt_pupil_simplified as eltps$/from . import elt_pupil_simplified as eltps/' \
        -e 's/^from long_messages import /from .long_messages import /' \
        -e 's/^import matplotlib.pyplot as plt$/import matplotlib; matplotlib.use("Agg"); import matplotlib.pyplot as plt/')"
    if [ "$EXPECTED" == "$(cat "$TARGET_FILE")" ]; then
        echo "   Removing the obsolete local sed patch from the core submodule"
        git -C "$CORE_DIR" checkout -- diversity.py
    else
        echo "⚠️  $TARGET_FILE has local modifications (relative imports) that are not the"
        echo "   old build.sh patch. Restore it with: git -C backend/app/core checkout -- diversity.py"
        exit 1
    fi
fi

echo "   ✅ Core found (used unmodified through app/core_loader.py)"
echo ""

# Install dependencies unless SKIP_PIP_INSTALL is set (used when called from monorepo scripts)
if [ -z "$SKIP_PIP_INSTALL" ]; then
    echo "==> Installing Python dependencies..."
    pip install -r "$SCRIPT_DIR/requirements.txt"
    echo ""
    echo "==> Build complete!"
else
    echo "==> Skipping pip install (SKIP_PIP_INSTALL is set)"
fi
