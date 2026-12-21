#!/usr/bin/env python3
"""
Orientation guard: what diversity.py shows on screen vs what the web UI shows.

1. Runs the core's own figure code (``Opticsetup.search_phase`` figure 1 and
   ``visualize_images`` figure 2, Agg backend) on a tiny setup and checks that
   every panel is ``imshow(A.T, origin='lower')`` (PSFs: ``fftshift(A.T)``) with
   non-inverted axes, A being the array the backend returns to the frontend.
2. Renders that convention with matplotlib (Agg, real pixels) for an asymmetric
   test pattern and compares it with ``frontend/src/lib/__fixtures__/orientation.json``,
   the fixture that ``frontend/src/lib/plotUtils.test.ts`` (``npm test``) checks the
   Plotly helpers/layouts against. ``--write-fixture`` regenerates it.
3. Checks the backend pupil/illumination PNG thumbnails (compute.generate_thumbnail).

Run from the repository root (no pytest needed; pytest also collects the test_* functions):

    python backend/tests/test_orientation.py [--write-fixture]
"""
import base64
import contextlib
import io
import json
import sys
from pathlib import Path

import numpy as np

BACKEND_DIR = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(BACKEND_DIR))

from phase_diversity_app.core_loader import div  # noqa: E402  (Agg backend, core unmodified)
from phase_diversity_app.compute import generate_thumbnail  # noqa: E402
import matplotlib.pyplot as plt  # noqa: E402
from matplotlib.backends.backend_agg import FigureCanvasAgg  # noqa: E402
from matplotlib.figure import Figure  # noqa: E402
from PIL import Image  # noqa: E402

FIXTURE = BACKEND_DIR.parent / "frontend" / "src" / "lib" / "__fixtures__" / "orientation.json"

# Asymmetric pattern in core indexing A[i][j] (i = numpy axis 0 = the core's x):
# unique values 0..47, so any flip/transpose/shift is detected exactly.
NI, NJ = 8, 6
PATTERN = np.arange(NI * NJ, dtype=float).reshape(NI, NJ)


def render(display: np.ndarray, origin: str) -> np.ndarray:
    """Draw ``imshow(display, origin=origin)`` with Agg and read the pixel values back.

    Returns the screen raster (first row = top of the screen) in pattern values.
    """
    vmax = float(PATTERN.max())
    rows, cols = display.shape
    cell = 10
    fig = Figure(figsize=(cols, rows), dpi=cell)
    canvas = FigureCanvasAgg(fig)
    ax = fig.add_axes((0, 0, 1, 1))
    ax.set_axis_off()
    ax.imshow(display, origin=origin, cmap="gray", vmin=0, vmax=vmax,
              interpolation="nearest", aspect="auto")
    canvas.draw()
    grey = np.asarray(canvas.buffer_rgba())[..., 0].astype(float)
    centres = grey[cell // 2::cell, cell // 2::cell][:rows, :cols]
    return np.rint(centres / 255 * vmax)


def expected_screens():
    """Screen rasters of the diversity.py convention for PATTERN (map and PSF views)."""
    return {
        # phase / illumination / pupil / raw images: imshow(A.T, origin='lower')
        "map_screen": render(PATTERN.T, "lower"),
        # PSFs (visualize_images.xsoft): imshow(fftshift(A.T), origin='lower')
        "psf_screen": render(np.fft.fftshift(PATTERN.T), "lower"),
    }


def tiny_setup():
    """Small asymmetric setup (one spider arm at 60 deg) with its own simulated PSFs."""
    args = dict(xc=None, yc=None, N=None, defoc_z=[-0.01, 0.01], pupilType=0, flattening=1.0,
                obscuration=0.2, angle=0.0, nedges=0, spiderAngle=np.pi / 3, spiderArms=[0.1],
                spiderOffset=[0.0], illum=[1.0], wvl=800e-9, fratio=30.0, pixelSize=7.4e-6,
                edgeblur_percent=3.0, object_fwhm_pix=0.0, object_shape="gaussian",
                basis="zernike", Jmax=11)
    with contextlib.redirect_stdout(io.StringIO()):
        p0 = div.Opticsetup(np.zeros((2, 32, 32)), **args)
        phase = np.zeros(10)
        phase[0], phase[5] = 3.0, 2.0  # tip + an asymmetric mode
        imgs = np.fft.fftshift(p0.psf(phase), axes=(1, 2)) * 1e3 + 1.0
        return div.Opticsetup(imgs, **args)


def _check_panel(ax, expected_core_array, what):
    images = ax.get_images()
    assert len(images) == 1, what
    im = images[0]
    assert im.origin == "lower", f"{what}: origin={im.origin}"
    assert not ax.yaxis_inverted() and not ax.xaxis_inverted(), f"{what}: inverted axis"
    shown = np.ma.getdata(im.get_array())
    assert np.allclose(shown, expected_core_array.T), f"{what}: not imshow(A.T)"


def test_core_figures_use_transposed_origin_lower():
    p = tiny_setup()
    with contextlib.redirect_stdout(io.StringIO()):
        p.search_phase(optax_flag=False, phase_flag=True, tolerance=1e-2)
        div.visualize_images(p, alpha=1.0)
    nm = p.wvl / (2 * np.pi) * 1e9
    fig1 = plt.figure(1)
    axes1 = fig1.axes
    # figure 1 (search_phase): retrieved phase w/o TT, w/o TT & defocus, pupil illumination
    _check_panel(axes1[0], p.mappy(p.phase_generator(p.phase, tiptilt=False) * nm), "phase notilt")
    _check_panel(axes1[1], p.mappy(p.phase_generator(p.phase, tiptilt=False, defoc=False) * nm),
                 "phase notiltdef")
    _check_panel([a for a in axes1 if a.get_title() == "Pupil illumination"][0],
                 p.mappy(p.pupillum), "pupil illumination")
    # figure 2 (visualize_images): input PSFs = fftshift((img - background).T)
    fig2 = plt.figure(2)
    psf_axes = [a for a in fig2.axes if a.get_title().startswith("Input PSF")]
    assert len(psf_axes) == p.nbim
    for i, ax in enumerate(psf_axes):
        shown = np.ma.getdata(ax.get_images()[0].get_array())
        assert ax.get_images()[0].origin == "lower" and not ax.yaxis_inverted()
        assert np.allclose(shown, np.fft.fftshift((p.img[i] - p.background[i]).T)), "input PSF"
    plt.close("all")


def test_fixture_matches_matplotlib_render():
    data = json.loads(FIXTURE.read_text())
    assert np.array_equal(np.array(data["pattern"]), PATTERN)
    for key, screen in expected_screens().items():
        assert np.array_equal(np.array(data[key]), screen), f"{key}: fixture out of date"
    # Sanity: the core's x (axis 0) runs left -> right, its y (axis 1) bottom -> top
    m = np.array(data["map_screen"])
    assert m[-1, 0] == PATTERN[0, 0] and m[-1, -1] == PATTERN[-1, 0] and m[0, 0] == PATTERN[0, -1]


def test_backend_thumbnail_orientation():
    url = generate_thumbnail(PATTERN, size=256)
    png = base64.b64decode(url.split(",", 1)[1])
    grey = np.asarray(Image.open(io.BytesIO(png)).convert("L"), dtype=float)
    values = np.rint(grey / 255 * PATTERN.max())  # thumbnail is min/max normalised
    assert np.array_equal(values, expected_screens()["map_screen"]), "thumbnail orientation"


def write_fixture():
    screens = expected_screens()
    data = {
        "_comment": (
            "Generated by backend/tests/test_orientation.py --write-fixture: screen rasters "
            "(first row = top) of diversity.py's display convention imshow(A.T, origin='lower') "
            "rendered by matplotlib Agg for the core-indexed pattern A[i][j]."
        ),
        "pattern": PATTERN.astype(int).tolist(),
        **{k: v.astype(int).tolist() for k, v in screens.items()},
    }
    FIXTURE.parent.mkdir(parents=True, exist_ok=True)
    FIXTURE.write_text(json.dumps(data, indent=None, separators=(",", ":")) + "\n")
    print(f"wrote {FIXTURE}")


if __name__ == "__main__":
    if "--write-fixture" in sys.argv:
        write_fixture()
    failed = 0
    for name, fn in list(globals().items()):
        if name.startswith("test_") and callable(fn):
            try:
                fn()
                print(f"PASS {name}")
            except Exception as e:  # noqa: BLE001 - report and continue
                failed += 1
                print(f"FAIL {name}: {e}")
    sys.exit(1 if failed else 0)
