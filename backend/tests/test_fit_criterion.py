#!/usr/bin/env python3
"""
Checks of compute.search_criterion: the fit criterion returned by the API (read
from the core's chi2 / nfree) is exactly what lmfit minimises at convergence.

The core's lmfit is wrapped (not modified): every model evaluation is recorded
with sum(w * (data - model)^2), w being the array lmfit receives, and the value
for the returned coefficients is compared with results.fit_criterion. Cases:
uniform weights, estimate_snr, saturation limit, both.

Run from the repository root (pytest also collects the test_* functions):

    MPLBACKEND=Agg python backend/tests/test_fit_criterion.py
"""
import importlib.util
import sys
from pathlib import Path

import numpy as np

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "backend"))

from phase_diversity_app import compute  # noqa: E402
from phase_diversity_app.core_loader import div, zer  # noqa: E402

CONFIG = {"xc": None, "yc": None, "N": None, "defoc_z": [-0.01, 0.01], "pupilType": 0,
          "flattening": 1.0, "obscuration": 0.28, "angle": 0.0, "nedges": 0,
          "spiderAngle": 0.0, "spiderArms": [], "spiderOffset": [], "illum": [1.0, 0, 0, 0],
          "wvl": 800e-9, "fratio": 30.0, "pixelSize": 7.4e-6, "edgeblur_percent": 3.0,
          "object_fwhm_pix": 0.7, "object_shape": "gaussian", "Jmax": 55, "basis": "eigen"}
FLAGS = dict(defoc_z_flag=False, focscale_flag=False, optax_flag=True, amplitude_flag=True,
             background_flag=True, phase_flag=True, illum_flag=False, objsize_flag=False,
             estimate_snr=False, saturation_limit=None, tolerance=1e-4, force=True,
             nb_modes=10)


def synthetic_images(N=64):
    spec = importlib.util.spec_from_file_location(
        "gen_synthetic_data", ROOT / "docs/audit-2026-12/tools/gen_synthetic_data.py")
    gen = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(gen)
    imgs, _ = gen.simulate(div, zer, N, [-0.01, 0.01], gen.TRUTH_ZERNIKE_NM, seed=1)
    return imgs


def run_with_lmfit_probe(images, **overrides):
    real_lmfit = div.lmfit
    probe = {}

    def wrapped(fmodel, x, coeffs, data, w=None, fit=None, **kw):
        y = data.flatten()
        ww = np.ones_like(y) if w is None else np.array(w).flatten()
        evals = {}

        def recording_model(xx, a):
            m = fmodel(xx, a)
            d = y - m
            evals[np.asarray(a, float).tobytes()] = float(np.sum(ww * d * d))  # as lmfit
            return m

        out = real_lmfit(recording_model, x, coeffs, data, w=w, fit=fit, **kw)
        a = out[0] if kw.get("full_output") else out  # full_output: (a, chi2, nfree)
        probe.update(chi2=evals[np.asarray(a, float).tobytes()],
                     nfree=int(np.sum(ww != 0)) - len(fit), nfit=len(fit))
        return out

    div.lmfit = wrapped
    try:
        payload = dict(FLAGS, images=images.tolist(), config=dict(CONFIG), **overrides)
        results = compute.run_search(payload, lambda line: None)["results"]
    finally:
        div.lmfit = real_lmfit
    return results["fit_criterion"], probe


def test_criterion_matches_lmfit():
    images = synthetic_images()
    satlim = 0.5 * float(images.max())
    cases = {
        "uniform": {},
        "estimate_snr": {"estimate_snr": True},
        "saturation": {"saturation_limit": satlim},
        "saturation+snr": {"saturation_limit": satlim, "estimate_snr": True},
    }
    for name, overrides in cases.items():
        fc, probe = run_with_lmfit_probe(images, **overrides)
        assert fc["chi2"] == probe["chi2"], (name, fc["chi2"], probe["chi2"])
        assert fc["nfree"] == probe["nfree"] and fc["nfit"] == probe["nfit"], (name, fc, probe)
        assert fc["reduced_chi2"] == fc["chi2"] / fc["nfree"]
        assert fc["uniform_weights"] == ("estimate_snr" not in overrides), (name, fc)
        assert (fc["zero_weight_pixels"] > 0) == ("saturation_limit" in overrides), (name, fc)
        print(f"PASS {name}: chi2={fc['chi2']:.6g} nfree={fc['nfree']} nfit={fc['nfit']} "
              f"reduced={fc['reduced_chi2']:.6g} excluded={fc['zero_weight_pixels']}")


if __name__ == "__main__":
    test_criterion_matches_lmfit()
