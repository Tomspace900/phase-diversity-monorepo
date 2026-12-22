#!/usr/bin/env python3
"""
Images of the About page: three synthetic observations and the phase that the core recovers
from them, with the display convention of diversity.py (imshow(A.T, origin="lower")).

    python scripts/gen_synthetic_data.py --out /tmp/pd-data
    python scripts/generate_about_images.py --data /tmp/pd-data

Writes frontend/public/about/*.png. Prerequisite: phase-diversity-app installed.
"""
import argparse
import contextlib
import io
from pathlib import Path

import matplotlib

matplotlib.use("Agg")
import numpy as np
from astropy.io import fits
from phase_diversity_app.core_loader import div
from PIL import Image

OUT = Path(__file__).resolve().parents[1] / "frontend" / "public" / "about"
NAMES = ("observed-minus-10mm", "observed-in-focus", "observed-plus-10mm")


def save(rgba: np.ndarray, name: str) -> None:
    """rgba[x, y], x to the right and y upwards on the screen."""
    pixels = np.flipud(rgba.swapaxes(0, 1))
    Image.fromarray((pixels * 255).round().astype(np.uint8)).save(OUT / f"{name}.png", optimize=True)


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--data", required=True, type=Path)
    data = parser.parse_args().data
    OUT.mkdir(parents=True, exist_ok=True)

    images = np.array([fits.getdata(data / f"nominal3_{i}.fits") for i in range(3)], dtype=float)
    for image, name in zip(images, NAMES):
        grey = np.sqrt((image - image.min()) / (image.max() - image.min()))
        save(np.repeat(grey[:, :, None], 3, axis=2), name)

    # Default setup of the interface (frontend/src/types/session.ts)
    with contextlib.redirect_stdout(io.StringIO()):
        opt = div.Opticsetup(
            images, xc=None, yc=None, N=None, defoc_z=[-0.01, 0.0, 0.01], pupilType=0,
            flattening=1.0, obscuration=0.28, angle=0.0, nedges=0, spiderAngle=0.0,
            spiderArms=[], spiderOffset=[], illum=[1.0, 0, 0, 0], wvl=800e-9, fratio=30.0,
            pixelSize=7.4e-6, edgeblur_percent=3.0, object_fwhm_pix=0.7,
            object_shape="gaussian", basis="eigen", Jmax=55, interactive=False,
        )
        opt.phase = np.zeros(20)
        opt.search_phase(phase_flag=True, optax_flag=True, amplitude_flag=True, tolerance=1e-5)

    phase = opt.mappy(opt.phase_generator(opt.phase, tiptilt=False, defoc=False))
    half = int(np.ceil(opt.pdiam * 1.1 / 2))
    zone = slice(opt.N // 2 - half, opt.N // 2 + half + 1)
    phase, pupil = phase[zone, zone], opt.pupilmap[zone, zone]
    bound = np.abs(phase).max()
    rgba = matplotlib.colormaps["RdBu_r"]((phase / bound + 1) / 2)
    rgba[..., 3] = pupil > 0
    save(rgba, "phase")


if __name__ == "__main__":
    main()
