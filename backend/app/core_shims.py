"""
Temporary workaround: reproducible 'eigen' / 'eigenfull' modal bases.

**Remove once upstream ricogendron/phase-diversity includes a reproducible eigen
basis** (a PR proposing a fixed ARPACK start vector, a sign convention and a
canonical basis for degenerate modes is being prepared). Then delete this file,
its call in ``core_loader.py`` and ``tests/test_core_shims.py``; keep
``basis_fingerprint`` (moved elsewhere) with a new version string, so that runs
computed with the shim cannot be continued with a different basis.

Problem (``diversity.py`` ``make_modal_basis`` / ``make_full_modal_basis``):
``eigsh`` starts ARPACK from a random vector and ``eigh`` returns eigenvectors
with arbitrary signs, and for a circular pupil many eigenvalues are exactly
degenerate (pairs such as tip/tilt, astigmatism...), so each eigenvector pair
can come out rotated. Two identical ``Opticsetup`` therefore get different
bases: fitted coefficients are not comparable between runs and "Continue from
run" re-injects coefficients into a different basis.

Fix, applied without editing the submodule (``apply()`` replaces the two module
functions of ``diversity``, which ``Opticsetup.__init__`` looks up at call time):

1. same matrix and same ``eigsh(k=Jmax)`` / ``eigh`` call as the core, but
   ``eigsh`` gets a fixed, deterministic start vector ``v0``. Not
   ``np.ones(nphi)``: the core's matrix is piston-removed (``P @ M @ P``), so the
   constant vector is in its null space and ARPACK cannot start from it;
2. canonical eigenvectors: eigenvalues equal to within ``DEGENERACY_RTOL`` are
   grouped, and each group's eigenvectors are replaced by the orthonormalised
   projection of fixed reference vectors on that eigenspace. This fixes the
   rotation of degenerate pairs and, for single modes, the sign (the mode is
   oriented so that its dot product with the reference vector is positive).
   "Largest-|value| coefficient positive" is not used: the pupil is symmetric,
   so odd modes have exact ties between opposite pixels and the choice would be
   decided by rounding noise;
3. the core's own ``orthogonalize_basis_wrt_tiptiltdefoc`` (unchanged).

The spanned subspace and the eigenvalues are those of the core (checked by
``tests/test_core_shims.py``), so a fit gives the same phase in nm; only the
coordinates (coefficients) become reproducible.
"""

import hashlib
import json
from typing import Any, Dict, Optional, Tuple

import numpy as np

# Part of every run's basis fingerprint: bump when the basis construction changes.
SHIM_VERSION = "eigen-canonical-v1"

# Relative gap below which eigenvalues are treated as degenerate. Exact
# degeneracies (circular pupil) are ~1e-17 relative; real splittings (spiders,
# flattening, pixel grid) are >= ~1e-7 in practice.
DEGENERACY_RTOL = 1e-10

_GOLDEN = (np.sqrt(5.0) - 1.0) / 2.0
_V0_INDEX = 997  # reference vector used as ARPACK start vector
_original: Dict[str, Any] = {}


def _reference_vector(n: int, index: int) -> np.ndarray:
    """Fixed generic vector (no RNG: identical across numpy versions and processes)."""
    k = np.arange(1, n + 1, dtype=np.float64)
    return np.cos(2.0 * np.pi * (_GOLDEN * (index + 1) * k + 0.1234 * (index + 1)))


def _piston_removed_kolmogorov_matrix(x: np.ndarray, y: np.ndarray) -> np.ndarray:
    """Same matrix as diversity.make_modal_basis / make_full_modal_basis."""
    mat = ((x[:, None] - x[None, :]) ** 2 + (y[:, None] - y[None, :]) ** 2) ** (5 / 6)
    nphi = x.size
    P = np.eye(nphi) - np.ones((nphi, nphi)) / nphi  # piston-removal matrix
    return P @ mat @ P


def canonicalize_eigenvectors(s: np.ndarray, B: np.ndarray) -> np.ndarray:
    """Deterministic eigenvectors for eigenvalues ``s`` (order kept) and columns ``B``."""
    B = np.array(B, dtype=np.float64, copy=True)
    n, m = B.shape
    scale = np.max(np.abs(s)) if s.size else 1.0
    start = 0
    ref_index = 0
    while start < m:
        stop = start + 1
        while stop < m and abs(s[stop] - s[stop - 1]) <= DEGENERACY_RTOL * scale:
            stop += 1
        V = B[:, start:stop]
        R = np.column_stack([_reference_vector(n, ref_index + i) for i in range(stop - start)])
        Q, T = np.linalg.qr(V @ (V.T @ R))  # projection of the references on the eigenspace
        signs = np.sign(np.diag(T))
        signs[signs == 0] = 1.0
        B[:, start:stop] = Q * signs[None, :]
        ref_index += stop - start
        start = stop
    return B


def modal_eigenpairs(x: np.ndarray, y: np.ndarray, Jmax: int) -> Tuple[np.ndarray, np.ndarray]:
    """Eigenpairs of the core's 'eigen' basis, before tip/tilt/defocus orthogonalisation."""
    from scipy.sparse.linalg import eigsh

    mat = _piston_removed_kolmogorov_matrix(x, y)
    s_eig, B = eigsh(mat, k=Jmax, v0=_reference_vector(x.size, _V0_INDEX))
    return s_eig, canonicalize_eigenvectors(s_eig, B)


def make_modal_basis(x, y, defoc, Jmax):
    """Reproducible replacement of diversity.make_modal_basis (same subspace)."""
    _, B = modal_eigenpairs(x, y, Jmax)
    return _original["orthogonalize"](x, y, defoc, B)


def make_full_modal_basis(x, y, defoc):
    """Reproducible replacement of diversity.make_full_modal_basis (same eigenvectors up to sign/rotation)."""
    mat = _piston_removed_kolmogorov_matrix(x, y)
    s_eig, B = np.linalg.eigh(mat)
    B = canonicalize_eigenvectors(s_eig, B)
    return _original["orthogonalize"](x, y, defoc, B)


def apply(div) -> None:
    """Install the reproducible basis functions in the core module (idempotent)."""
    if not _original:
        _original["make_modal_basis"] = div.make_modal_basis
        _original["make_full_modal_basis"] = div.make_full_modal_basis
        _original["orthogonalize"] = div.orthogonalize_basis_wrt_tiptiltdefoc  # core's own
    div.make_modal_basis = make_modal_basis
    div.make_full_modal_basis = make_full_modal_basis


def original(name: str):
    """The core's unpatched function (tests / comparisons)."""
    return _original[name]


# --------------------------------------------------------------------------- fingerprint

# OpticalConfigRequest fields that determine the phase basis: the pupil pixels
# (pupil geometry, sampling = N, wvl, fratio, pixelSize) and the basis itself.
BASIS_CONFIG_KEYS = (
    "basis", "Jmax", "N", "pupilType", "flattening", "obscuration", "angle", "nedges",
    "spiderAngle", "spiderArms", "spiderOffset", "edgeblur_percent", "wvl", "fratio",
    "pixelSize",
)


def basis_fingerprint(cfg: Dict[str, Any], computation_size: int, nphi: Optional[int]) -> str:
    """Short hash identifying the modal basis of a run.

    ``computation_size`` is the size actually used by the core (``cfg['N']`` may
    be None = data format). Two runs can exchange coefficients ("Continue from
    run") only if their fingerprints are equal.
    """
    data = {k: cfg.get(k) for k in BASIS_CONFIG_KEYS}
    data["N"] = int(computation_size)
    data["nphi"] = nphi
    data["shim"] = SHIM_VERSION
    blob = json.dumps(data, sort_keys=True, default=float)
    return hashlib.sha256(blob.encode()).hexdigest()[:16]
