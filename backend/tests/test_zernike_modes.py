#!/usr/bin/env python3
"""
Guard for the Zernike mode thumbnails shown by the modal coefficients chart
(frontend/public/zernike-modes/ZNN.png, made by scripts/generate_zernike_modes.py).

They must follow diversity.py's convention: arrays indexed [x, y]
(meshgrid indexing='ij', theta = arctan2(y, x)) shown with imshow(Z.T, origin='lower'),
i.e. x from left to right and y from bottom to top, red = positive (RdBu_r).

Run from the repository root:  python backend/tests/test_zernike_modes.py
"""
import importlib.util
import sys
from pathlib import Path

import numpy as np
from PIL import Image

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "backend"))

from phase_diversity_app.core_loader import zer  # noqa: E402

MODES_DIR = ROOT / "frontend" / "public" / "zernike-modes"


def _load_script():
    spec = importlib.util.spec_from_file_location(
        "generate_zernike_modes", ROOT / "scripts" / "generate_zernike_modes.py"
    )
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


def _redness_at(png, fx, fy):
    """Red minus blue at fractional position (fx: 0 left -> 1 right, fy: 0 bottom -> 1 top)
    of the plotted disc (the colorbar on the right is excluded)."""
    a = np.asarray(Image.open(png).convert("RGB")).astype(float)
    sub = a[:, : int(a.shape[1] * 0.78)]
    ys, xs = np.nonzero(sub.sum(axis=2) < 740)
    y0, y1, x0, x1 = ys.min(), ys.max(), xs.min(), xs.max()
    px = int(x0 + fx * (x1 - x0))
    py = int(y1 - fy * (y1 - y0))
    return sub[py, px, 0] - sub[py, px, 2]


def test_mode_shape_matches_core_convention():
    script = _load_script()
    size = 64
    for i in (2, 3, 5, 7, 8, 16, 17):
        Z = script.generate_mode_shape(i, size=size)
        t = np.linspace(-1, 1, size)
        x, y = np.meshgrid(t, t, indexing="ij")  # as Opticsetup: [x, y]
        r = np.sqrt(x**2 + y**2)
        ref = zer.zer(r, np.arctan2(y, x), i)
        inside = r <= 1
        assert np.allclose(Z[inside], ref[inside]), f"Z{i} does not match the core's zer()"


def test_thumbnails_orientation():
    # Z2 (tip, 2 r cos(theta)) grows along x: positive (red) on the right
    assert _redness_at(MODES_DIR / "Z02.png", 0.85, 0.5) > 50
    assert _redness_at(MODES_DIR / "Z02.png", 0.15, 0.5) < -50
    # Z3 (tilt, 2 r sin(theta)) grows along y: positive at the top
    assert _redness_at(MODES_DIR / "Z03.png", 0.5, 0.85) > 50
    assert _redness_at(MODES_DIR / "Z03.png", 0.5, 0.15) < -50
    # Z8 (coma, (3r^3 - 2r) cos(theta)): negative at x = +0.4, positive at x = -0.4,
    # zero on the y axis
    assert _redness_at(MODES_DIR / "Z08.png", 0.7, 0.5) < -50
    assert _redness_at(MODES_DIR / "Z08.png", 0.3, 0.5) > 50
    assert abs(_redness_at(MODES_DIR / "Z08.png", 0.5, 0.7)) < 30


if __name__ == "__main__":
    test_mode_shape_matches_core_convention()
    test_thumbnails_orientation()
    print("OK: Zernike thumbnails follow diversity.py's orientation (x right, y up)")
