#!/usr/bin/env python3
"""
Checks of what the app relies on in the phase-diversity core.

- "Continue from run": repeated calls and separate processes build the same
  eigen / eigenfull bases, and basis_fingerprint changes with what defines the
  basis, not with the rest;
- "Run anyway": a suspicious configuration gives a 409 with the core's warning,
  and force=True runs it and reports the warning;
- continuing a run with more modes keeps its coefficients, the others start at 0.

Run from the repository root (pytest also collects the test_* functions):

    MPLBACKEND=Agg python backend/tests/test_core_integration.py
"""
import contextlib
import io
import subprocess
import sys
from pathlib import Path

import numpy as np

BACKEND_DIR = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(BACKEND_DIR))

from phase_diversity_app import compute  # noqa: E402
from phase_diversity_app.core_loader import div  # noqa: E402
from test_fit_criterion import synthetic_images  # noqa: E402

UI_CONFIG = dict(xc=None, yc=None, N=None, defoc_z=[-0.01, 0.01], pupilType=0, flattening=1.0,
                 obscuration=0.28, angle=0.0, nedges=0, spiderAngle=0.0, spiderArms=[],
                 spiderOffset=[], illum=[1.0, 0, 0, 0], wvl=800e-9, fratio=30.0,
                 pixelSize=7.4e-6, edgeblur_percent=3.0, object_fwhm_pix=0.7,
                 object_shape="gaussian", basis="eigen", Jmax=55)


def pupil_coords(N=128, **overrides):
    """tip, tilt, defoc pupil vectors of the core for the UI default setup."""
    cfg = dict(UI_CONFIG, basis="zernike", Jmax=11, **overrides)
    with contextlib.redirect_stdout(io.StringIO()):
        p = div.Opticsetup(np.zeros((2, N, N)), **cfg)
    return p.tip, p.tilt, p.defoc


def test_bases_start_with_tip_tilt_defocus():
    x, y, d = pupil_coords(N=48)  # small nphi: eigenfull is a full diagonalisation
    ttd = np.array([x, y, d - d.mean()]).T
    ttd /= np.linalg.norm(ttd, axis=0)
    eigen = div.make_modal_basis(x, y, d, 30)
    assert np.abs(eigen.sum(axis=0)).max() < 1e-6, "piston"  # eigenfull holds the piston mode
    for B in (eigen, div.make_full_modal_basis(x, y, d)):
        assert np.allclose(B[:, :3], ttd, atol=1e-12)
        assert np.allclose(np.linalg.norm(B, axis=0), 1)
        assert np.abs(ttd.T @ B[:, 3:]).max() < 1e-6, "modes >= 4 contain tip/tilt/defocus"


_CHILD = r"""
import contextlib, io, sys
import numpy as np
sys.path.insert(0, sys.argv[1])
from phase_diversity_app.core_loader import div
cfg = dict(xc=None, yc=None, N=None, defoc_z=[-0.01, 0.01], pupilType=0, flattening=1.0,
           obscuration=0.28, angle=0.0, nedges=0, spiderAngle=0.0, spiderArms=[], spiderOffset=[],
           illum=[1.0, 0, 0, 0], wvl=800e-9, fratio=30.0, pixelSize=7.4e-6, edgeblur_percent=3.0,
           object_fwhm_pix=0.7, object_shape="gaussian", basis="eigen", Jmax=55)
with contextlib.redirect_stdout(io.StringIO()):
    p = div.Opticsetup(np.zeros((2, 128, 128)), **cfg)
buf = io.BytesIO()
np.save(buf, p.phase_basis)
sys.stdout.buffer.write(buf.getvalue())
"""


def _basis_in_new_process(threads="1"):
    """phase_basis of a default-UI Opticsetup built in a fresh Python process."""
    env = {"OMP_NUM_THREADS": threads, "OPENBLAS_NUM_THREADS": threads, "MKL_NUM_THREADS": threads,
           "PATH": "/usr/bin:/bin"}
    out = subprocess.run([sys.executable, "-c", _CHILD, str(BACKEND_DIR)],
                         capture_output=True, check=True, env=env).stdout
    return np.load(io.BytesIO(out))


def test_reproducible_in_process_and_across_processes():
    x, y, d = pupil_coords()
    diff_inprocess = np.abs(div.make_modal_basis(x, y, d, 55) - div.make_modal_basis(x, y, d, 55)).max()
    xs, ys, ds = pupil_coords(N=48)
    assert np.array_equal(div.make_full_modal_basis(xs, ys, ds), div.make_full_modal_basis(xs, ys, ds))
    a = _basis_in_new_process()
    b = _basis_in_new_process()
    c = _basis_in_new_process(threads="4")
    diff_same = np.abs(a - b).max()
    diff_threads = np.abs(a - c).max()
    print(f"    max |basis diff|: {diff_inprocess:.2e} in one process, {diff_same:.2e} across processes, "
          f"{diff_threads:.2e} with 1 vs 4 BLAS threads")
    assert diff_inprocess == 0.0
    assert diff_same == 0.0
    assert diff_threads < 1e-9


def test_basis_fingerprint():
    fp = compute.basis_fingerprint
    base = fp(UI_CONFIG, 128, 1236)
    assert base == fp(dict(UI_CONFIG, illum=[1.0], defoc_z=[-0.02, 0.02], object_fwhm_pix=0), 128, 1236)
    for key, value in (("Jmax", 30), ("basis", "zernike"), ("obscuration", 0.3),
                       ("spiderArms", [0.05]), ("wvl", 700e-9)):
        assert fp(dict(UI_CONFIG, **{key: value}), 128, 1236) != base, key
    assert fp(UI_CONFIG, 96, 1236) != base


def test_confirmation_required_then_forced():
    # 13 um pixels: 1.8 pixels per diffraction pattern, below Shannon's 2
    payload = dict(images=synthetic_images().tolist(),
                   config=dict(UI_CONFIG, pixelSize=13e-6), force=False, nb_modes=4,
                   defoc_z_flag=False, focscale_flag=False, optax_flag=False, amplitude_flag=True,
                   background_flag=False, phase_flag=True, illum_flag=False, objsize_flag=False,
                   estimate_snr=False, saturation_limit=None, tolerance=1e-2)
    try:
        compute.run_search(payload, lambda line: None)
        raise AssertionError("no confirmation asked")
    except compute.ComputeError as e:
        body = e.body()
        assert e.status == 409 and body["code"] == "confirmation_required"
        assert len(body["warnings"]) == 1 and "Shannon" in body["warnings"][0]

    warnings = compute.run_search(dict(payload, force=True), lambda line: None)["warnings"]
    assert warnings[0] == f"Confirmed by the user (Run anyway): {body['warnings'][0]}"
    assert compute.run_preview(payload, lambda line: None)["warnings"][0] == body["warnings"][0]


def test_mode_counts_splitting_a_pair():
    images = synthetic_images()

    def counts(**config):
        payload = dict(images=images.tolist(), config=dict(UI_CONFIG, **config))
        return compute.run_preview(payload, lambda line: None)["config_info"]["pair_splitting_modes"]

    circular = counts()
    assert 20 in circular and not {10, 15, 19, 21, 22} & set(circular), circular
    assert all(b - a > 1 for a, b in zip(circular, circular[1:])), "pairs, never triplets"
    assert [n for n in counts(basis="eigenfull") if n < 55] == [n for n in circular if n < 55]
    assert counts(basis="zernike") == []
    # an off-axis spider breaks the symmetry of the pupil: no equivalent modes left
    assert counts(spiderAngle=0.4, spiderArms=[0.08], spiderOffset=[0.2]) == []

    flags = dict(defoc_z_flag=False, focscale_flag=False, optax_flag=True, amplitude_flag=True,
                 background_flag=True, illum_flag=False, objsize_flag=False, estimate_snr=False,
                 saturation_limit=None, tolerance=1e-2)
    for n, phase_flag, expected in ((20, True, True), (21, True, False), (20, False, False)):
        payload = dict(flags, images=images.tolist(), config=UI_CONFIG, nb_modes=n, phase_flag=phase_flag)
        warnings = compute.run_search(payload, lambda line: None)["warnings"]
        assert any("equivalent pair" in w for w in warnings) == expected, (n, phase_flag)


def test_continue_with_more_modes():
    payload = dict(images=synthetic_images().tolist(), config=UI_CONFIG, nb_modes=10,
                   defoc_z_flag=False, focscale_flag=False, optax_flag=True, amplitude_flag=True,
                   background_flag=True, phase_flag=True, illum_flag=False, objsize_flag=False,
                   estimate_snr=False, saturation_limit=None, tolerance=1e-5)
    first = compute.run_search(payload, lambda line: None)
    keys = ("phase", "illum", "defoc_z", "optax_x", "optax_y", "focscale", "object_fwhm_pix",
            "amplitude", "background")
    config = dict(UI_CONFIG, initial_basis_fingerprint=first["config_info"]["basis_fingerprint"],
                  **{f"initial_{k}": first["results"][k] for k in keys})

    def resume(**changes):
        return compute.run_search(dict(payload, config=config, **changes), lambda line: None)

    # phase not fitted: the phase returned is the starting point
    start = resume(nb_modes=15, phase_flag=False)["results"]["phase"]
    assert start == first["results"]["phase"] + [0.0] * 5
    assert len(resume(nb_modes=None)["results"]["phase"]) == 10

    more = resume(nb_modes=15)
    assert more["config_info"]["fitted_modes"] == len(more["results"]["phase"]) == 15
    assert np.any(more["results"]["phase"][10:])
    chi2 = [r["results"]["fit_criterion"]["chi2"] for r in (first, more)]
    assert chi2[1] < chi2[0], chi2

    for n in (9, 56):
        try:
            resume(nb_modes=n)
            raise AssertionError(f"nb_modes={n} accepted")
        except compute.ComputeError as e:
            assert e.status == 400


def test_default_modes_limited_to_the_basis():
    payload = dict(images=synthetic_images().tolist(), nb_modes=None,
                   defoc_z_flag=False, focscale_flag=False, optax_flag=True, amplitude_flag=True,
                   background_flag=True, phase_flag=True, illum_flag=False, objsize_flag=False,
                   estimate_snr=False, saturation_limit=None, tolerance=1e-5)
    for basis, jmax, expected in (("eigen", 5, 5), ("zernike", 5, 4), ("eigen", 55, 10)):
        config = dict(UI_CONFIG, basis=basis, Jmax=jmax)
        first = compute.run_search(dict(payload, config=config), lambda line: None)
        phase = first["results"]["phase"]
        assert len(phase) == first["config_info"]["fitted_modes"] == expected, (basis, jmax)
        assert len(first["results"]["phase_nm_rms"]["per_mode"]) == expected
        config.update(initial_phase=phase,
                      initial_basis_fingerprint=first["config_info"]["basis_fingerprint"])
        resumed = compute.run_search(dict(payload, config=config), lambda line: None)
        assert len(resumed["results"]["phase"]) == expected


def test_core_location():
    from phase_diversity_app import core_loader

    original = div.__file__
    try:
        for file, local in (("/env/lib/python3.13/site-packages/phase_diversity/diversity.py", False),
                            ("/work/phase-diversity/diversity.py", True)):
            div.__file__ = file
            assert core_loader.core_location() == {"path": str(Path(file).parent), "local_copy": local}
    finally:
        div.__file__ = original


if __name__ == "__main__":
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
