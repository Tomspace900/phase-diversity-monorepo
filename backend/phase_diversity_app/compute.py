"""
Computations on Eric Gendron's core: request validation, memory guard,
Opticsetup creation, preview and phase search.

Everything here works on plain dicts (``request.model_dump()``) so that it can
run in a separate worker process. The core's stdout is captured by
:class:`CoreOutput` (lines forwarded to ``emit``); the core runs in its
non-interactive mode, a confirmation it needs is returned as a 409.

Errors meant for the API client are raised as :class:`ComputeError`
(HTTP status + JSON body).
"""

import base64
import contextlib
import hashlib
import io
import json
import logging
import math
import os
import re
import time
from typing import Any, Callable, Dict, List, Optional

import numpy as np
from PIL import Image

from .core_loader import div

logger = logging.getLogger(__name__)

Emit = Callable[[str], None]

# Server-side memory cap for one computation (GiB), see estimate_memory_bytes()
DEFAULT_MAX_MEMORY_GB = 4.0


def max_memory_bytes() -> float:
    try:
        gb = float(os.environ.get("PD_MAX_MEMORY_GB", DEFAULT_MAX_MEMORY_GB))
    except ValueError:
        gb = DEFAULT_MAX_MEMORY_GB
    return gb * 1024**3


class ComputeError(Exception):
    """Error returned to the API client as ``status`` + JSON ``{"detail": ..., **extra}``."""

    def __init__(self, status: int, detail: str, **extra: Any):
        super().__init__(detail)
        self.status = status
        self.detail = detail
        self.extra = extra

    def body(self) -> Dict[str, Any]:
        return {"detail": self.detail, **self.extra}


# --------------------------------------------------------------------------- core stdout

_ANSI = re.compile(r"\x1b\[[0-9;]*m")


def strip_ansi(text: str) -> str:
    return _ANSI.sub("", text)


class CoreOutput(io.TextIOBase):
    """File-like stdout replacement for the core's ``print`` output.

    - complete lines are forwarded to ``emit`` (WebSocket logs);
    - lines that are warnings for the user are collected in ``warnings``.
    """

    # Core messages worth surfacing as non-blocking warnings (matched on ANSI-free
    # text), with how the following lines are attached to them:
    # "dash" = lines starting with "- ", "paragraph" = until the next blank line.
    _WARNING_PATTERNS = (
        (re.compile(r"^Redundant configuration"), "dash"),
        (re.compile(r"^The modal basis that will be used"), "paragraph"),
        (re.compile(r"warning", re.IGNORECASE), "dash"),
    )

    def __init__(self, emit: Emit):
        super().__init__()
        self._emit = emit
        self._partial = ""
        self.warnings: List[str] = []
        self._continuation: Optional[str] = None

    def writable(self) -> bool:
        return True

    def write(self, text: str) -> int:
        self._partial += text
        *lines, self._partial = self._partial.split("\n")
        for line in lines:
            self._line(line.rstrip("\r"))
        return len(text)

    def flush(self) -> None:  # nothing buffered outside complete lines
        pass

    def close_partial(self) -> None:
        if self._partial:
            self._line(self._partial)
            self._partial = ""

    def _line(self, line: str) -> None:
        if line.strip():
            self._emit(line)
        clean = strip_ansi(line).strip()
        for pattern, continuation in self._WARNING_PATTERNS:
            if pattern.search(clean):
                self.warnings.append(clean)
                self._continuation = continuation
                return
        if self._continuation == "dash" and clean.startswith("- "):
            # e.g. "- Blocking tip DoF on phase vector. Phase will be tip-free."
            self.warnings[-1] += " " + clean[2:]
        elif self._continuation == "paragraph" and clean:
            self.warnings[-1] += " " + clean
        else:
            self._continuation = None


@contextlib.contextmanager
def core_session(emit: Emit):
    """Capture the core's stdout for one computation."""
    out = CoreOutput(emit)
    with contextlib.redirect_stdout(out):
        try:
            yield out
        finally:
            out.close_partial()


# --------------------------------------------------------------------------- validation


def as_image_cube(images: Any) -> np.ndarray:
    try:
        img = np.asarray(images, dtype=np.float64)
    except (ValueError, TypeError) as e:
        raise ComputeError(400, f"Images must be a 3D array [n_images, H, W] of numbers: {e}")
    if img.ndim != 3 or min(img.shape) < 1:
        raise ComputeError(400, f"Images must be a 3D array [n_images, H, W], got shape {img.shape}.")
    check_finite(img)
    return img


def check_finite(img: np.ndarray, names: Optional[List[str]] = None) -> None:
    bad = ~np.isfinite(img)
    if not bad.any():
        return
    counts = bad.reshape(bad.shape[0], -1).sum(axis=1)
    parts = [
        f"{names[i] if names else f'image {i + 1}'}: {int(n)} pixel(s)"
        for i, n in enumerate(counts)
        if n
    ]
    raise ComputeError(
        400,
        "Images contain NaN or infinite pixel values (" + "; ".join(parts) + "). "
        "The algorithm cannot use them: replace bad/dead pixels (e.g. by the local "
        "median or the background level) before uploading.",
    )


def crop_size(shape, cfg: Dict[str, Any]) -> int:
    """Data format Ncrop chosen by the core's check_image_format()."""
    _, ix, iy = shape
    xc = ix // 2 if cfg.get("xc") is None else cfg["xc"]
    yc = iy // 2 if cfg.get("yc") is None else cfg["yc"]
    ncrop = 2 * min(xc, ix - xc, yc, iy - yc)
    if cfg.get("N") is not None:
        ncrop = min(ncrop, cfg["N"])
        ncrop -= ncrop % 2
    return int(ncrop)


MIN_IMAGES = 2
MAX_IMAGES = 10


def validate_geometry(img: np.ndarray, cfg: Dict[str, Any]) -> None:
    nbim, ix, iy = img.shape
    if not MIN_IMAGES <= nbim <= MAX_IMAGES:
        raise ComputeError(
            400, f"{MIN_IMAGES} to {MAX_IMAGES} images are required, got {nbim}."
        )
    defoc = cfg.get("defoc_z") or []
    if len(defoc) != nbim:
        raise ComputeError(
            400,
            f"defoc_z has {len(defoc)} value(s) but {nbim} image(s) were given: "
            "one defocus distance per image is required.",
        )
    if nbim != min(img.shape):
        raise ComputeError(
            400,
            f"Image cube shape {img.shape}: the first axis must be the image index and "
            "be the smallest dimension (n_images, H, W).",
        )
    for key, size in (("xc", ix), ("yc", iy)):
        v = cfg.get(key)
        if v is not None and not 0 < v < size:
            raise ComputeError(400, f"{key}={v} is outside the image (0 < {key} < {size}).")
    if crop_size(img.shape, cfg) < 8:
        raise ComputeError(
            400,
            f"The square area used by the algorithm ({crop_size(img.shape, cfg)} px) is too "
            "small: check xc/yc (they must leave room around the PSF) and N.",
        )


def estimate_memory_bytes(shape, cfg: Dict[str, Any], nb_modes: Optional[int]) -> Dict[str, float]:
    """Order-of-magnitude upper bound of the RAM needed by one computation.

    Dominated by the modal basis: 'eigen'/'eigenfull' diagonalise a dense
    nphi x nphi matrix (the core itself warns about 3*8*nphi^2 bytes; the
    temporaries of the computation are counted here, ~5 matrices), 'zonal'
    stores an nphi x nphi identity. The fit adds the Jacobian
    (n_data x n_fitted_parameters). nphi is estimated from the pupil diameter
    in pixels N * pixelSize / (fratio * wvl), as computed by the core.
    """
    nbim = shape[0]
    ncrop = crop_size(shape, cfg)
    n = cfg.get("N") or ncrop
    pdiam = n * cfg["pixelSize"] / (cfg["fratio"] * cfg["wvl"])
    area = math.pi / 4 * pdiam**2
    if cfg.get("pupilType") == 1 and (cfg.get("nedges") or 0) >= 3:
        k = cfg["nedges"]
        area *= k * math.tan(math.pi / k) / math.pi  # polygon around the inscribed disk
    area *= max(1.0, cfg.get("flattening") or 1.0)
    area *= (1 + (cfg.get("edgeblur_percent") or 0) / 100) ** 2
    nphi = int(min(area, n * n))

    basis = cfg.get("basis", "eigen")
    jmax = min(cfg.get("Jmax") or 55, nphi)
    if basis in ("eigen", "eigenfull"):
        basis_bytes = 5 * 8 * nphi**2
    elif basis == "zonal":
        basis_bytes = 2 * 8 * nphi**2
    else:  # zernike
        basis_bytes = 3 * 8 * nphi * jmax
    modes = nphi if basis == "zonal" else (nb_modes or 10)
    nfit = modes + 6 * nbim + len(cfg.get("illum") or [1]) + 2
    fit_bytes = 2 * 8 * nbim * ncrop**2 * nfit
    psf_bytes = 10 * 16 * nbim * n**2
    total = basis_bytes + fit_bytes + psf_bytes
    return {"total": float(total), "nphi": nphi, "N": int(n), "basis": basis_bytes}


def check_memory(shape, cfg: Dict[str, Any], nb_modes: Optional[int]) -> None:
    est = estimate_memory_bytes(shape, cfg, nb_modes)
    cap = max_memory_bytes()
    if est["total"] <= cap:
        return
    gib = est["total"] / 1024**3
    raise ComputeError(
        400,
        f"This configuration would need about {gib:,.1f} GB of memory "
        f"(server limit {cap / 1024**3:g} GB, PD_MAX_MEMORY_GB). With a computation "
        f"size of {est['N']}x{est['N']} px the pupil holds about {est['nphi']:,} phase "
        f"points, and the '{cfg.get('basis')}' basis grows with their square. "
        "Crop the images around the PSF (set N, e.g. 128 or 256 in the setup), "
        "or use the 'zernike' basis.",
        code="memory_limit",
        estimated_gb=round(gib, 2),
        limit_gb=cap / 1024**3,
    )


# --------------------------------------------------------------------------- core objects


def build_opticsetup(img: np.ndarray, cfg: Dict[str, Any], force: bool):
    """Create the core's Opticsetup, turning its exceptions into API errors.

    ``force`` answers "yes" to the confirmations the core asks for on suspicious
    configurations; their texts are then in ``opticsetup.warnings``.
    """
    try:
        return div.Opticsetup(
            img_collection=img,
            xc=cfg.get("xc"),
            yc=cfg.get("yc"),
            N=cfg.get("N"),
            defoc_z=cfg["defoc_z"],
            pupilType=cfg["pupilType"],
            flattening=cfg["flattening"],
            obscuration=cfg["obscuration"],
            angle=cfg["angle"],
            nedges=cfg["nedges"],
            spiderAngle=cfg["spiderAngle"],
            spiderArms=cfg["spiderArms"],
            spiderOffset=cfg["spiderOffset"],
            illum=cfg["illum"],
            wvl=cfg["wvl"],
            fratio=cfg["fratio"],
            pixelSize=cfg["pixelSize"],
            edgeblur_percent=cfg["edgeblur_percent"],
            object_fwhm_pix=cfg["object_fwhm_pix"],
            object_shape=cfg["object_shape"],
            basis=cfg["basis"],
            Jmax=cfg["Jmax"],
            interactive=False,
            assume_yes=force,
        )
    except div.ConfirmationRequired as e:
        raise ComputeError(
            409,
            "The algorithm asks for a confirmation before continuing with this "
            "configuration. Check the warning, fix the setup, or run anyway.",
            code="confirmation_required",
            warnings=[strip_ansi(str(e)).strip()],
        )
    except ValueError as e:
        raise ComputeError(400, f"Invalid configuration: {strip_ansi(str(e)).strip()}")


def setup_warnings(opticsetup) -> List[str]:
    """Suspicious points of the configuration that the core asks to confirm."""
    return [strip_ansi(w).strip() for w in opticsetup.warnings]


# OpticalConfigRequest fields that determine the phase basis: the pupil pixels
# (pupil geometry, sampling = N, wvl, fratio, pixelSize) and the basis itself.
BASIS_CONFIG_KEYS = (
    "basis", "Jmax", "N", "pupilType", "flattening", "obscuration", "angle", "nedges",
    "spiderAngle", "spiderArms", "spiderOffset", "edgeblur_percent", "wvl", "fratio",
    "pixelSize",
)

# Change it whenever the core builds a different basis for the same configuration
# (mode signs and rotations included): older runs can then no longer be continued.
BASIS_VERSION = "core-0.1"


def basis_fingerprint(cfg: Dict[str, Any], computation_size: int, nphi: Optional[int]) -> str:
    """Short hash identifying the modal basis of a run.

    ``computation_size`` is the size actually used by the core (``cfg['N']`` may
    be None = data format). Two runs can exchange coefficients ("Continue from
    run") only if their fingerprints are equal.
    """
    data = {k: cfg.get(k) for k in BASIS_CONFIG_KEYS}
    data["N"] = int(computation_size)
    data["nphi"] = nphi
    data["basis_version"] = BASIS_VERSION
    blob = json.dumps(data, sort_keys=True, default=float)
    return hashlib.sha256(blob.encode()).hexdigest()[:16]


def basis_size_of(opticsetup) -> int:
    """Number of modes available in the core's phase basis (columns of phase_basis)."""
    return int(opticsetup.phase_basis.shape[1])


def pair_splitting_mode_counts(opticsetup) -> List[int]:
    """Numbers of fitted modes n that separate two equivalent modes, n and n + 1.

    On a symmetric pupil, eigen modes come in degenerate pairs (same eigenvalue):
    any rotation of a pair is as valid, so fitting only one of the two gives a
    result that depends on the arbitrary choice made by the core. The eigenvalues
    are recomputed from the final basis (Rayleigh quotients of the core's matrix,
    see diversity.make_modal_basis). Modes 1-3 are pure tip, tilt and defocus.
    """
    if opticsetup.basis_type not in ("eigen", "eigenfull"):
        return []
    x, y, B = opticsetup.tip, opticsetup.tilt, opticsetup.phase_basis
    B = B - B.mean(axis=0)
    mat = ((x[:, None] - x[None, :]) ** 2 + (y[:, None] - y[None, :]) ** 2) ** (5 / 6)
    eigenvalues = np.sum(B * (mat @ B), axis=0)[3:]
    same = np.isclose(eigenvalues[1:], eigenvalues[:-1], rtol=1e-6, atol=0)
    return [int(i) + 4 for i in np.nonzero(same)[0]]


def check_continuation_basis(cfg: Dict[str, Any], config_info: Dict[str, Any], out: CoreOutput) -> None:
    """Refuse to inject a previous run's coefficients into a different modal basis."""
    if cfg.get("initial_phase") is None:
        return
    expected = cfg.get("initial_basis_fingerprint")
    if expected is None:
        out.warnings.append(
            "initial_phase was given without initial_basis_fingerprint: the modal basis of "
            "the continued run could not be checked."
        )
        return
    if expected != config_info["basis_fingerprint"]:
        raise ComputeError(
            409,
            "This run cannot be continued with the current setup: its phase coefficients "
            "belong to a different modal basis (basis type, Jmax, pupil, wavelength, "
            "f-ratio, pixel size or computation size changed since that run, or the run was "
            "computed before reproducible bases). Restore that run's setup, or reset to the "
            "initial setup and start a new run.",
            code="basis_mismatch",
            expected_fingerprint=expected,
            current_fingerprint=config_info["basis_fingerprint"],
        )


def set_fitted_modes(opticsetup, nb_modes: Optional[int], initial_phase) -> None:
    """Size the core's phase vector before search_phase.

    The core fits len(opticsetup.phase) modes and initialises it to np.zeros(10)
    (core README: ``mysetup.phase = np.zeros(20)`` to fit more); this default is
    reduced to the basis size when the basis has fewer modes. When a run is
    continued with more modes, its coefficients are kept and the added modes
    start from zero.
    """
    basis_size = basis_size_of(opticsetup)
    if opticsetup.basis_type == "zonal" and nb_modes is not None:
        raise ComputeError(
            400,
            f"nb_modes cannot be set with the zonal basis: every pupil point "
            f"({basis_size}) is fitted. Leave it empty or choose another basis.",
        )
    if initial_phase is not None:
        n = len(initial_phase)
        if nb_modes is not None and nb_modes < n:
            raise ComputeError(
                400,
                f"nb_modes={nb_modes} is lower than the {n} modes of the run being "
                f"continued (initial_phase): modes can only be added. Reset to the "
                f"initial setup to fit fewer modes.",
            )
        if n > basis_size:
            raise ComputeError(
                400,
                f"initial_phase has {n} coefficients but the "
                f"{opticsetup.basis_type} basis only has {basis_size} modes "
                f"(Jmax / pupil changed since that run?).",
            )
    if nb_modes is not None and nb_modes > basis_size:
        raise ComputeError(
            400,
            f"nb_modes={nb_modes} exceeds the size of the {opticsetup.basis_type} "
            f"basis ({basis_size} modes). Increase Jmax in the setup or fit fewer modes.",
        )
    if initial_phase is not None:
        phase = np.zeros(nb_modes or n)
        phase[:n] = initial_phase
        opticsetup.phase = phase
        logger.info(
            f"   ↻ Continuing with initial phase ({n} coefficients, "
            f"{phase.size - n} modes added at zero)"
        )
    elif nb_modes is not None:
        opticsetup.phase = np.zeros(nb_modes)
    elif opticsetup.basis_type != "zonal" and len(opticsetup.phase) > basis_size:
        opticsetup.phase = np.zeros(basis_size)
    logger.info(f"   Fitting {len(opticsetup.phase)} phase modes (basis size {basis_size})")


def calculate_config_info(opticsetup, cfg: Dict[str, Any]) -> Dict[str, Any]:
    """Configuration information from an Opticsetup instance"""
    sampling_factor = cfg["wvl"] * cfg["fratio"] / cfg["pixelSize"]
    nphi = opticsetup.idx[0].size
    basis_size = basis_size_of(opticsetup)
    return {
        "pdiam": float(opticsetup.pdiam),
        "nphi": int(nphi),
        "sampling_factor": float(sampling_factor),
        "computation_format": f"{opticsetup.N}x{opticsetup.N}",
        "data_format": f"{opticsetup.Ncrop}x{opticsetup.Ncrop}",
        "basis_type": opticsetup.basis_type,
        # Size of the modal basis (kept as "phase_modes" for stored sessions)
        "phase_modes": int(basis_size),
        "basis_size": int(basis_size),
        # Number of modes actually fitted (length of the phase vector)
        "fitted_modes": int(len(opticsetup.phase)),
        # Identifies the modal basis: "Continue from run" requires the same value
        "basis_fingerprint": basis_fingerprint(cfg, opticsetup.N, int(nphi)),
    }


def generate_thumbnail(image_2d: np.ndarray, size: int = 128) -> str:
    """Generate base64 PNG thumbnail from 2D numpy array

    Core algorithm uses [x, y] convention, but PIL expects [height, width] = [y, x].
    We transpose to match PIL's expected format and flip vertically to get origin='lower' effect.
    """
    if image_2d.size == 0:
        raise ValueError("Cannot generate thumbnail from empty array")

    img_min, img_max = image_2d.min(), image_2d.max()
    if img_max > img_min:
        img_normalized = ((image_2d - img_min) / (img_max - img_min) * 255).astype(np.uint8)
    else:
        img_normalized = np.full_like(image_2d, 128, dtype=np.uint8)

    # Transpose from [x, y] to [y, x] and flip vertically to match origin='lower'
    img_normalized = np.flipud(img_normalized.T)

    img_pil = Image.fromarray(img_normalized)
    img_pil.thumbnail((size, size), Image.Resampling.LANCZOS)

    buffer = io.BytesIO()
    img_pil.save(buffer, format="PNG")
    img_base64 = base64.b64encode(buffer.getvalue()).decode("utf-8")

    return f"data:image/png;base64,{img_base64}"


def generate_opticsetup_thumbnails(opticsetup):
    """Generate both pupil and illumination thumbnails from an Opticsetup instance"""
    pupil_image = generate_thumbnail(opticsetup.pupilmap, size=256)
    illumination_map = opticsetup.mappy(opticsetup.pupillum)
    illumination_image = generate_thumbnail(illumination_map, size=256)
    return pupil_image, illumination_image


def prepare(payload: Dict[str, Any], nb_modes: Optional[int] = None) -> np.ndarray:
    """Validate images + config and check the memory cap, before touching the core."""
    cfg = payload["config"]
    img = as_image_cube(payload["images"])
    validate_geometry(img, cfg)
    check_memory(img.shape, cfg, nb_modes)
    return img


# --------------------------------------------------------------------------- endpoints


def run_preview(payload: Dict[str, Any], emit: Emit) -> Dict[str, Any]:
    """Pupil preview and config info, without search_phase.

    Confirmations are auto-accepted here (the preview is where the user discovers
    the core's warnings, returned in ``warnings``); the memory cap still applies.
    """
    cfg = payload["config"]
    img = prepare(payload)
    with core_session(emit) as out:
        logger.info("⚙️  Creating Opticsetup for preview...")
        opticsetup = build_opticsetup(img, cfg, force=True)
        pupil_image, illumination_image = generate_opticsetup_thumbnails(opticsetup)
        config_info = calculate_config_info(opticsetup, cfg)
        config_info["pair_splitting_modes"] = pair_splitting_mode_counts(opticsetup)
    logger.info(
        f"✅ Preview complete: pdiam={config_info['pdiam']:.1f}, nphi={config_info['nphi']}, "
        f"sampling={config_info['sampling_factor']:.2f}"
    )
    return {
        "success": True,
        "config_info": config_info,
        "pupil_image": pupil_image,
        "illumination_image": illumination_image,
        "warnings": setup_warnings(opticsetup) + out.warnings,
    }


def run_search(payload: Dict[str, Any], emit: Emit) -> Dict[str, Any]:
    """Complete phase diversity search. Returns the API response dict."""
    start_time = time.time()
    cfg = payload["config"]
    img = prepare(payload, payload.get("nb_modes") or len(cfg.get("initial_phase") or []) or None)
    logger.info(f"🔬 Starting phase diversity search on {img.shape}...")

    with core_session(emit) as out:
        opticsetup = build_opticsetup(img, cfg, force=bool(payload.get("force")))

        # Continuation: same modal basis as the continued run (409 otherwise)
        check_continuation_basis(cfg, calculate_config_info(opticsetup, cfg), out)

        # Number of fitted modes / continuation phase (400 if inconsistent)
        set_fitted_modes(opticsetup, payload.get("nb_modes"), cfg.get("initial_phase"))

        # Inject initial values if provided (for continuation from previous run)
        if cfg.get("initial_illum") is not None:
            # Core stores illum as ndarray since upstream 0f0ce79
            opticsetup.illum = np.array(cfg["initial_illum"])
        if cfg.get("initial_defoc_z") is not None:
            opticsetup.defoc_z = np.array(cfg["initial_defoc_z"])
        if cfg.get("initial_optax_x") is not None:
            opticsetup.optax_x = np.array(cfg["initial_optax_x"])
        if cfg.get("initial_optax_y") is not None:
            opticsetup.optax_y = np.array(cfg["initial_optax_y"])
        if cfg.get("initial_focscale") is not None:
            opticsetup.focscale = cfg["initial_focscale"]
        if cfg.get("initial_object_fwhm_pix") is not None:
            opticsetup.object_fwhm_pix = cfg["initial_object_fwhm_pix"]
        if cfg.get("initial_amplitude") is not None:
            opticsetup.amplitude = np.array(cfg["initial_amplitude"])
        if cfg.get("initial_background") is not None:
            opticsetup.background = np.array(cfg["initial_background"])

        pupil_image, illumination_image = generate_opticsetup_thumbnails(opticsetup)
        config_info = calculate_config_info(opticsetup, cfg)
        config_info["pair_splitting_modes"] = pair_splitting_mode_counts(opticsetup)
        logger.info(
            f"   pdiam={config_info['pdiam']:.1f}, nphi={config_info['nphi']}, "
            f"sampling={config_info['sampling_factor']:.2f}"
        )

        # Saturation management (core >= 0f0ce79): pixels above the limit get a
        # weight of 0 in the fit. None means "no limit" (np.inf for the core).
        requested_limit = payload.get("saturation_limit")
        saturation_limit = float(requested_limit) if requested_limit is not None else np.inf
        saturated_mask = opticsetup.img > saturation_limit
        saturated_pixels = [int(n) for n in saturated_mask.sum(axis=(1, 2))]

        opticsetup.search_phase(
            defoc_z_flag=payload["defoc_z_flag"],
            focscale_flag=payload["focscale_flag"],
            optax_flag=payload["optax_flag"],
            amplitude_flag=payload["amplitude_flag"],
            background_flag=payload["background_flag"],
            phase_flag=payload["phase_flag"],
            illum_flag=payload["illum_flag"],
            objsize_flag=payload["objsize_flag"],
            estimate_snr=payload["estimate_snr"],
            saturation_limit=saturation_limit,
            verbose=True,
            tolerance=payload["tolerance"],
        )
    logger.info("✅ Phase search completed")

    results = extract_results(opticsetup, saturation_limit, requested_limit, saturated_pixels)

    warnings = [f"Confirmed by the user (Run anyway): {w}" for w in setup_warnings(opticsetup)]
    warnings += out.warnings
    if not payload["phase_flag"]:
        warnings.append(
            "Phase fitting is off (phase_flag): the phase map is the initial value, not a fit."
        )
    elif (n := config_info["fitted_modes"]) in config_info["pair_splitting_modes"]:
        warnings.append(
            f"Modes {n} and {n + 1} are an equivalent pair, but only mode {n} was fitted: the "
            f"result depends on an arbitrary choice. Fit {n - 1} or {n + 1} modes instead."
        )

    duration_ms = int((time.time() - start_time) * 1000)
    logger.info(f"✅ Search complete in {duration_ms}ms")
    return {
        "success": True,
        "config_info": config_info,
        "pupil_image": pupil_image,
        "illumination_image": illumination_image,
        "results": results,
        "duration_ms": duration_ms,
        "warnings": warnings,
    }


def per_mode_rms_nm(opticsetup) -> Optional[Dict[str, List[float]]]:
    """Signed RMS (nm) over the pupil of each fitted mode's phase contribution.

    For mode k the contribution is the core's own ``phase_generator`` applied to
    a vector holding only coefficient k (i.e. ``coef_k * phase_basis[:, k]`` in
    radians), converted to nm with ``wvl / 2pi``. Two definitions, the same as
    the core's "Phase statistics" printout (``search_phase``):

    - ``weighted``: sqrt(sum(phi^2 * pupillum) / sum(pupillum)), the definition of
      the core's figure titles and of the UI's headline WFE (rms_stats.weighted_*);
    - ``raw``: np.std(phi) over the pupil pixels.

    The sign is the sign of the coefficient. For orthogonal, piston-free modes
    (eigen bases) sqrt(sum over modes >= 4 of rms^2) equals the total RMS without
    tip/tilt/defocus (exactly for ``raw``; ``weighted`` differs slightly because
    the pupillum weights are < 1 on blurred edges). Zernike modes are not
    orthogonal on an obscured / pixelated pupil, so the quadratic sum is only
    approximate there. None for the zonal basis (one "mode" per pupil pixel).
    ``weighted`` and ``raw`` are this projection for every mode, modes 1-3
    included; the UI shows ``per_mode`` (see mode_nm_rms_per_mode).
    """
    if opticsetup.basis_type == "zonal":
        return None
    nm = opticsetup.wvl / (2 * np.pi) * 1e9
    w = np.asarray(opticsetup.pupillum, dtype=float)
    phase = np.asarray(opticsetup.phase, dtype=float)
    n = min(phase.size, opticsetup.phase_basis.shape[1])
    weighted: List[float] = []
    raw: List[float] = []
    for k in range(n):
        single = np.zeros_like(phase)
        single[k] = phase[k]
        phi = opticsetup.phase_generator(single) * nm
        sign = 1.0 if phase[k] >= 0 else -1.0
        weighted.append(sign * float(np.sqrt(np.sum(phi**2 * w) / np.sum(w))))
        raw.append(sign * float(np.std(phi)))
    return {"weighted": weighted, "raw": raw}


def search_criterion(opticsetup) -> Dict[str, Any]:
    """Criterion minimised by search_phase, at the solution, as given by the core.

    chi2 = sum(w * (data - model)^2) over all pixels of all images, with
    w = ``opticsetup.weight`` as left by search_phase (None -> 1; 1/variance with
    estimate_snr; 0 on pixels above the saturation limit), and
    nfree = count(w != 0) - nfit.
    """
    w = opticsetup.weight
    w = np.ones(opticsetup.img.size) if w is None else np.asarray(w, dtype=float).ravel()
    nonzero = int(np.count_nonzero(w))
    nfree = int(opticsetup.nfree)
    return {
        "chi2": float(opticsetup.chi2),
        "nfree": nfree,
        "nfit": nonzero - nfree,
        "reduced_chi2": float(opticsetup.reduced_chi2),
        # Weighting used by the fit: runs are only comparable with the same one
        "zero_weight_pixels": w.size - nonzero,
        "uniform_weights": bool(np.all(w[w != 0] == 1.0)),
    }


def mode_nm_rms_per_mode(
    weighted: List[float], tiptilt_defocus_nm: List[float]
) -> List[float]:
    """Per-mode nm rms shown by the UI (Eric Gendron, 2026-12-21).

    Modes 1-3 (tip, tilt, defocus): the core's own values, Zernike-normalised
    (``self.convert * self.phase[0:3]``, the core's tip/tilt/defocus table, same
    as ``tiptilt_defocus_stats``); modes >= 4: the weighted per-mode projection.
    """
    n = len(weighted)
    return [float(v) for v in tiptilt_defocus_nm[: min(3, n)]] + list(weighted[3:])


def extract_results(
    opticsetup, saturation_limit, requested_limit, saturated_pixels
) -> Dict[str, Any]:
    # Extract all results
    phase_map = opticsetup.mappy(opticsetup.phase_generator(opticsetup.phase))

    # Phase statistics calculations (matching diversity.py lines 1164-1184)
    phi_pupil_nm = (
        opticsetup.phase_generator(opticsetup.phase) * opticsetup.wvl / (2 * np.pi) * 1e9
    )
    phi_pupil_nm_notilt = (
        opticsetup.phase_generator(opticsetup.phase, tiptilt=False)
        * opticsetup.wvl
        / (2 * np.pi)
        * 1e9
    )
    phi_pupil_nm_notiltdef = (
        opticsetup.phase_generator(opticsetup.phase, tiptilt=False, defoc=False)
        * opticsetup.wvl
        / (2 * np.pi)
        * 1e9
    )

    # RMS statistics
    rms_value = float(np.std(phi_pupil_nm))
    wrms_value = float(
        np.sqrt(np.sum(phi_pupil_nm**2 * opticsetup.pupillum) / np.sum(opticsetup.pupillum))
    )
    rms_value_notilt = float(np.std(phi_pupil_nm_notilt))
    wrms_value_notilt = float(
        np.sqrt(
            np.sum(phi_pupil_nm_notilt**2 * opticsetup.pupillum) / np.sum(opticsetup.pupillum)
        )
    )
    rms_value_notiltdef = float(np.std(phi_pupil_nm_notiltdef))
    wrms_value_notiltdef = float(
        np.sqrt(
            np.sum(phi_pupil_nm_notiltdef**2 * opticsetup.pupillum)
            / np.sum(opticsetup.pupillum)
        )
    )

    # Phase maps (matching diversity.py lines 1212, 1221)
    phase_map_notilt = opticsetup.mappy(phi_pupil_nm_notilt)
    phase_map_notiltdef = opticsetup.mappy(phi_pupil_nm_notiltdef)

    # Pupil illumination (matching diversity.py line 1230)
    pupillum_map = opticsetup.mappy(opticsetup.pupillum)

    # Tip/Tilt/Defocus statistics (matching diversity.py lines 1186-1203)
    ttf = opticsetup.convert * opticsetup.phase[0:3]
    a2_nmrms = float(ttf[0] * opticsetup.wvl / (2 * np.pi) * 1e9)
    a2_lD = float(ttf[0] * 4 / (2 * np.pi))
    a2_pix = float(ttf[0] * opticsetup.rad2pix)
    a2_m = float(ttf[0] * opticsetup.rad2dist)
    a3_nmrms = float(ttf[1] * opticsetup.wvl / (2 * np.pi) * 1e9)
    a3_lD = float(ttf[1] * 4 / (2 * np.pi))
    a3_pix = float(ttf[1] * opticsetup.rad2pix)
    a3_m = float(ttf[1] * opticsetup.rad2dist)
    a4_nmrms = float(ttf[2] * opticsetup.wvl / (2 * np.pi) * 1e9)
    a4_pix = float(ttf[2] * opticsetup.rad2z / opticsetup.fratio / opticsetup.pixelSize)
    a4_m = float(ttf[2] * opticsetup.rad2z)

    # Compute model images and differences (matching visualize_images lines 1310-1316)
    coeffs = opticsetup.encode_coefficients(
        opticsetup.defoc_z,
        opticsetup.focscale,
        opticsetup.optax_x,
        opticsetup.optax_y,
        opticsetup.amplitude,
        opticsetup.background,
        opticsetup.phase,
        opticsetup.illum,
        opticsetup.object_fwhm_pix,
    )
    psfs = div.compute_psfs(opticsetup, coeffs)
    model_images = np.reshape(psfs, opticsetup.img.shape)
    if np.isfinite(saturation_limit):
        # Same convention as core visualize_images(satlim=...): clip both
        # images to the limit so excluded (saturated) pixels do not dominate
        # the residual maps.
        image_differences = np.clip(opticsetup.img, None, saturation_limit) - np.clip(
            model_images, None, saturation_limit
        )
    else:
        image_differences = opticsetup.img - model_images

    # Optical axis position in pixels (matching visualize_images lines 1318-1320)
    cc = opticsetup.img.shape[1] / 2
    k = 4 * opticsetup.fratio * (1 * opticsetup.wvl / 2 / np.pi) / opticsetup.pixelSize
    optax_x_pix = [float(cc - k * x) for x in opticsetup.optax_x]
    optax_y_pix = [float(cc - k * y) for y in opticsetup.optax_y]

    phase_nm_rms = per_mode_rms_nm(opticsetup)
    if phase_nm_rms is not None:
        phase_nm_rms["per_mode"] = mode_nm_rms_per_mode(
            phase_nm_rms["weighted"], [a2_nmrms, a3_nmrms, a4_nmrms]
        )

    return {
        "phase": opticsetup.phase.tolist(),
        # Per-mode signed RMS in nm (see per_mode_rms_nm, mode_nm_rms_per_mode);
        # "phase" stays the raw basis coefficients, reused as initial_phase by
        # "Continue from run".
        "phase_nm_rms": phase_nm_rms,
        # Criterion minimised by search_phase (see search_criterion)
        "fit_criterion": search_criterion(opticsetup),
        "phase_map": phase_map.tolist(),
        "phase_map_notilt": phase_map_notilt.tolist(),
        "phase_map_notiltdef": phase_map_notiltdef.tolist(),
        "pupilmap": opticsetup.pupilmap.tolist(),
        "pupillum": pupillum_map.tolist(),
        "defoc_z": opticsetup.defoc_z.tolist(),
        "focscale": float(opticsetup.focscale),
        "optax_x": opticsetup.optax_x.tolist(),
        "optax_y": opticsetup.optax_y.tolist(),
        "optax_pixels": {"x": optax_x_pix, "y": optax_y_pix},
        "amplitude": opticsetup.amplitude.tolist(),
        "background": opticsetup.background.tolist(),
        # np.asarray: core returns an ndarray (list before upstream 0f0ce79)
        "illum": np.asarray(opticsetup.illum).tolist(),
        "object_fwhm_pix": float(opticsetup.object_fwhm_pix),
        "origin_images": opticsetup.img.tolist(),
        "model_images": model_images.tolist(),
        "image_differences": image_differences.tolist(),
        "saturation": {
            "limit": requested_limit,
            "saturated_pixels": saturated_pixels,
            "pixels_per_image": int(opticsetup.img.shape[1] * opticsetup.img.shape[2]),
        },
        "rms_stats": {
            "raw": rms_value,
            "weighted": wrms_value,
            "raw_notilt": rms_value_notilt,
            "weighted_notilt": wrms_value_notilt,
            "raw_notiltdef": rms_value_notiltdef,
            "weighted_notiltdef": wrms_value_notiltdef,
        },
        "tiptilt_defocus_stats": {
            "tip": {"nm_rms": a2_nmrms, "lambda_D": a2_lD, "pixels": a2_pix, "mm": a2_m * 1e3},
            "tilt": {"nm_rms": a3_nmrms, "lambda_D": a3_lD, "pixels": a3_pix, "mm": a3_m * 1e3},
            "defocus": {"nm_rms": a4_nmrms, "pixels": a4_pix, "mm": a4_m * 1e3},
        },
    }
