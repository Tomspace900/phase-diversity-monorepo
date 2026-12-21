#!/usr/bin/env python3
"""
Checks of phase_diversity_app/core_shims.py (reproducible eigen bases, temporary until upstream fix).

- the shim spans the same subspace with the same eigenvalues as the core's
  original make_modal_basis / make_full_modal_basis;
- repeated calls and separate processes build bit-identical bases (repeated
  calls of the original differ);
- basis_fingerprint changes with what defines the basis, not with the rest.

Run from the repository root (pytest also collects the test_* functions):

    python backend/tests/test_core_shims.py
"""
import contextlib
import io
import subprocess
import sys
from pathlib import Path

import numpy as np

BACKEND_DIR = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(BACKEND_DIR))

from phase_diversity_app import core_shims  # noqa: E402
from phase_diversity_app.core_loader import div  # noqa: E402  (shims applied on import)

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


def projector(B):
    Q, _ = np.linalg.qr(B)
    return Q @ Q.T


def test_shim_is_installed():
    assert div.make_modal_basis is core_shims.make_modal_basis
    assert div.make_full_modal_basis is core_shims.make_full_modal_basis


def test_eigen_same_eigenvalues_and_subspace_as_core():
    from scipy.sparse.linalg import eigsh

    for overrides in ({}, dict(spiderAngle=np.pi / 3, spiderArms=[0.06], spiderOffset=[0.0])):
        x, y, d = pupil_coords(**overrides)
        mat = core_shims._piston_removed_kolmogorov_matrix(x, y)
        s_core, B_core = eigsh(mat, k=55)  # the core's call (random start vector)
        s_shim, B_shim = core_shims.modal_eigenpairs(x, y, 55)
        assert np.allclose(s_shim, s_core, rtol=1e-9, atol=0), "eigenvalues"
        assert np.allclose(B_shim.T @ B_shim, np.eye(55), atol=1e-10), "orthonormal"
        assert np.abs(projector(B_shim) - projector(B_core)).max() < 1e-8, "eigen subspace"
        # Final basis (after the core's tip/tilt/defocus orthogonalisation)
        final_core = core_shims.original("make_modal_basis")(x, y, d, 55)
        final_shim = div.make_modal_basis(x, y, d, 55)
        assert final_shim.shape == final_core.shape
        assert np.abs(projector(final_shim) - projector(final_core)).max() < 1e-8, "basis span"
        assert np.allclose(final_shim[:, :3], final_core[:, :3]), "pure tip/tilt/defocus first"


def test_eigenfull_same_eigenspaces_as_core():
    x, y, d = pupil_coords(N=48)  # small nphi: full diagonalisation
    mat = core_shims._piston_removed_kolmogorov_matrix(x, y)
    s, B_core = np.linalg.eigh(mat)
    B_shim = core_shims.canonicalize_eigenvectors(s, B_core)
    assert np.allclose(B_shim.T @ B_shim, np.eye(B_shim.shape[1]), atol=1e-10)
    assert np.allclose(mat @ B_shim, B_shim * s[None, :], atol=1e-8 * np.abs(s).max())
    final_core = core_shims.original("make_full_modal_basis")(x, y, d)
    final_shim = div.make_full_modal_basis(x, y, d)
    assert final_shim.shape == final_core.shape
    assert np.abs(projector(final_shim) - projector(final_core)).max() < 1e-8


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
    # The core's eigsh starts ARPACK from its internal random generator: a fresh process
    # always gets the same first basis, but every later call in the same process differs
    # (e.g. a long-running server, a notebook, or preview + search in one process).
    x, y, d = pupil_coords()
    original = core_shims.original("make_modal_basis")
    diff_original = np.abs(original(x, y, d, 55) - original(x, y, d, 55)).max()
    diff_shim_inprocess = np.abs(div.make_modal_basis(x, y, d, 55) - div.make_modal_basis(x, y, d, 55)).max()
    a = _basis_in_new_process()
    b = _basis_in_new_process()
    c = _basis_in_new_process(threads="4")
    diff_same = np.abs(a - b).max()
    diff_threads = np.abs(a - c).max()
    print(f"    max |basis diff| original core, 2 calls in one process: {diff_original:.2e}; "
          f"shim: {diff_shim_inprocess:.2e} in one process, {diff_same:.2e} across processes, "
          f"{diff_threads:.2e} with 1 vs 4 BLAS threads")
    assert diff_original > 1e-3  # documents the upstream problem
    assert diff_shim_inprocess == 0.0
    assert diff_same == 0.0
    assert diff_threads < 1e-9


def test_basis_fingerprint():
    fp = core_shims.basis_fingerprint
    base = fp(UI_CONFIG, 128, 1236)
    assert base == fp(dict(UI_CONFIG, illum=[1.0], defoc_z=[-0.02, 0.02], object_fwhm_pix=0), 128, 1236)
    for key, value in (("Jmax", 30), ("basis", "zernike"), ("obscuration", 0.3),
                       ("spiderArms", [0.05]), ("wvl", 700e-9)):
        assert fp(dict(UI_CONFIG, **{key: value}), 128, 1236) != base, key
    assert fp(UI_CONFIG, 96, 1236) != base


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
