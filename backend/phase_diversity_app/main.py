#!/usr/bin/env python3
"""
FastAPI Backend for Phase Diversity Web Application
Stateless compute gateway - all state managed by frontend
"""

import asyncio
import datetime
import io
import os
import sys
import logging
import time
from typing import List, Literal, Optional, Dict, Any, Tuple
from contextlib import asynccontextmanager
from pathlib import Path
from urllib.parse import urlsplit

import numpy as np
from astropy.io import fits
from fastapi import FastAPI, File, UploadFile, WebSocket, HTTPException, Request
from fastapi.responses import FileResponse, JSONResponse
from starlette.middleware.trustedhost import TrustedHostMiddleware
from pydantic import BaseModel, Field
from starlette.concurrency import run_in_threadpool

from . import compute
from . import __version__
from .core_loader import core_location, core_version
from .jobs import JOB_ID_PATTERN, jobs
from .updates import check_release, update_command

logging.basicConfig(
    level=os.environ.get("PD_LOG_LEVEL", "INFO"),
    format="%(asctime)s - %(levelname)s - %(message)s",
    handlers=[logging.StreamHandler(sys.stdout)],
)
logger = logging.getLogger(__name__)

active_websockets: List[WebSocket] = []

class OpticalConfigRequest(BaseModel):
    # Bounds below only mirror what the core itself rejects or asks about
    # (wavelength > 1 cm and pixel > 1 mm are treated by the core as unit errors).
    xc: Optional[int] = Field(
        None, description="Center x coordinate (auto-detect if None)"
    )
    yc: Optional[int] = Field(
        None, description="Center y coordinate (auto-detect if None)"
    )
    N: Optional[int] = Field(
        None, ge=8, description="Computation size (auto-detect if None)"
    )
    defoc_z: List[float] = Field(..., description="Defocus values in meters")
    pupilType: int = Field(0, ge=0, le=2, description="0: disk, 1: polygon, 2: ELT")
    flattening: float = Field(1.0, gt=0, description="Pupil flattening (ellipticity)")
    obscuration: float = Field(
        0.0, ge=0, lt=1, description="Central obscuration ratio, in [0, 1["
    )
    angle: float = Field(0.0, description="Pupil rotation angle in radians")
    nedges: int = Field(0, ge=0, description="Number of polygon edges (if pupilType=1)")
    spiderAngle: float = Field(0.0, description="Spider rotation angle in radians")
    spiderArms: List[float] = Field(
        default_factory=list, description="Spider arm widths"
    )
    spiderOffset: List[float] = Field(
        default_factory=list, description="Spider arm offsets"
    )
    illum: List[float] = Field(
        default_factory=lambda: [1.0], description="Illumination per image"
    )
    wvl: float = Field(
        550e-9, gt=0, lt=1e-2, description="Wavelength in meters (e.g. 550e-9)"
    )
    fratio: float = Field(18.0, gt=0, description="Focal ratio (f-number)")
    pixelSize: float = Field(
        7.4e-6, gt=0, lt=1e-3, description="Pixel size in meters (e.g. 7.4e-6)"
    )
    edgeblur_percent: float = Field(3.0, ge=0, description="Edge blur percentage")
    object_fwhm_pix: float = Field(
        0.0, ge=0, description="Object FWHM in pixels (0 = point source)"
    )
    object_shape: Literal["gaussian", "disk", "square"] = Field(
        "gaussian", description="Object shape: gaussian, disk or square"
    )
    basis: Literal["eigen", "eigenfull", "zernike", "zonal"] = Field(
        "eigen", description="Phase basis: eigen, eigenfull, zernike, or zonal"
    )
    Jmax: int = Field(
        55, ge=4, description="Size of the modal basis (eigen/zernike), not the fitted modes"
    )

    # Initial values for continuation from previous run
    initial_phase: Optional[List[float]] = Field(
        None, description="Initial phase coefficients (from previous run)"
    )
    initial_basis_fingerprint: Optional[str] = Field(
        None,
        max_length=64,
        description=(
            "config_info.basis_fingerprint of the run whose initial_phase is given. "
            "If it differs from the current setup's basis, the request is refused "
            "(409, code basis_mismatch) instead of injecting the coefficients into "
            "another basis."
        ),
    )
    initial_illum: Optional[List[float]] = Field(
        None, description="Initial illumination coefficients"
    )
    initial_defoc_z: Optional[List[float]] = Field(
        None, description="Initial defocus values"
    )
    initial_optax_x: Optional[List[float]] = Field(
        None, description="Initial optical axis X shifts"
    )
    initial_optax_y: Optional[List[float]] = Field(
        None, description="Initial optical axis Y shifts"
    )
    initial_focscale: Optional[float] = Field(None, description="Initial focal scale")
    initial_object_fwhm_pix: Optional[float] = Field(
        None, description="Initial object FWHM"
    )
    initial_amplitude: Optional[List[float]] = Field(
        None,
        description="Initial amplitude values (currently recomputed by the core's search_phase)",
    )
    initial_background: Optional[List[float]] = Field(
        None, description="Initial background values"
    )


class PreviewConfigRequest(BaseModel):
    images: List[List[List[float]]] = Field(..., description="3D image array [N, H, W]")
    config: OpticalConfigRequest
    job_id: Optional[str] = Field(
        None,
        pattern=JOB_ID_PATTERN.pattern,
        description="Client-chosen id, to cancel the job with POST /api/jobs/{job_id}/cancel",
    )


class SearchPhaseRequest(BaseModel):
    images: List[List[List[float]]] = Field(..., description="3D image array [N, H, W]")
    config: OpticalConfigRequest
    job_id: Optional[str] = Field(
        None,
        pattern=JOB_ID_PATTERN.pattern,
        description="Client-chosen id, to cancel the job with POST /api/jobs/{job_id}/cancel",
    )
    defoc_z_flag: bool = Field(False, description="Fit defocus distances")
    focscale_flag: bool = Field(False, description="Fit focal scale")
    optax_flag: bool = Field(False, description="Fit optical axis shifts")
    amplitude_flag: bool = Field(True, description="Fit image amplitudes")
    background_flag: bool = Field(False, description="Fit background levels")
    phase_flag: bool = Field(True, description="Fit phase aberrations")
    illum_flag: bool = Field(False, description="Fit illumination")
    objsize_flag: bool = Field(False, description="Fit object size")
    estimate_snr: bool = Field(False, description="Estimate SNR for optimal weighting")
    saturation_limit: Optional[float] = Field(
        None,
        gt=0,
        allow_inf_nan=False,
        description=(
            "Pixel value (raw ADU, same units as the uploaded images) above which "
            "pixels are excluded from the fit (weight=0). None = no limit."
        ),
    )
    nb_modes: Optional[int] = Field(
        None,
        ge=3,
        description=(
            "Number of phase modes fitted (length of the core's phase vector). "
            "None = core default (10 for eigen/eigenfull/zernike, or the basis size if "
            "smaller; all points for zonal). "
            "Must not exceed the basis size (Jmax for eigen, Jmax-1 for zernike, nphi "
            "for eigenfull). The first 3 modes are tip, tilt and defocus. Ignored by "
            "the zonal basis (400 if given). With config.initial_phase: None = its "
            "length; a larger value adds modes starting from zero, a smaller one is "
            "refused (400)."
        ),
    )
    force: bool = Field(
        False,
        description=(
            "Answer 'yes' to the core's confirmation prompts (e.g. Shannon sampling "
            "violated, many phase points). Without it such a request returns 409 "
            "with the core's message in 'warnings'. The server memory cap "
            "(PD_MAX_MEMORY_GB) applies in any case."
        ),
    )
    verbose: bool = Field(True, description="Verbose output (the core always logs)")
    tolerance: float = Field(1e-5, gt=0, description="Convergence tolerance")



def log_timestamp(t: float) -> str:
    """Same format as the logging module's asctime (parsed by the frontend)."""
    dt = datetime.datetime.fromtimestamp(t)
    return dt.strftime("%Y-%m-%d %H:%M:%S,") + f"{dt.microsecond // 1000:03d}"


class LogBroadcaster:
    """Sends log lines to every connected /ws/logs client, in order.

    ``publish`` is called on the event loop (the job pump threads go through
    ``loop.call_soon_threadsafe``); a single task drains the queue so that a
    slow client never reorders messages.
    """

    def __init__(self) -> None:
        self.queue: "asyncio.Queue[str]" = asyncio.Queue()
        self.task: Optional["asyncio.Task[None]"] = None

    def publish(self, t: float, line: str) -> None:
        self.queue.put_nowait(f"{log_timestamp(t)}|{line}")

    async def run(self) -> None:
        while True:
            msg = await self.queue.get()
            for ws in list(active_websockets):
                try:
                    await ws.send_text(msg)
                except Exception:
                    if ws in active_websockets:
                        active_websockets.remove(ws)


broadcaster = LogBroadcaster()


def core_log(t: float, line: str) -> None:
    """One line printed by the core in a job process: server log + WebSocket."""
    logger.info(f"[CORE] {line}")
    broadcaster.publish(t, line)


@asynccontextmanager
async def lifespan(app: FastAPI):
    logger.info("🚀 Phase Diversity API starting up...")
    broadcaster.task = asyncio.create_task(broadcaster.run())
    yield
    jobs.shutdown()
    broadcaster.task.cancel()
    logger.info("👋 Phase Diversity API shutting down...")


app = FastAPI(
    title="Phase Diversity API",
    description="REST API for optical phase retrieval from defocused images",
    version=__version__,
    lifespan=lifespan,
)


class JSONErrorMiddleware:
    """Unhandled errors (e.g. a response that cannot be serialised) become JSON 500s.

    Pure ASGI (not @app.middleware("http")): BaseHTTPMiddleware hides client
    disconnects from Request.is_disconnected(), which job cancellation uses.
    """

    def __init__(self, app):
        self.app = app

    async def __call__(self, scope, receive, send):
        if scope["type"] != "http":
            return await self.app(scope, receive, send)
        response_started = False

        async def send_tracking(message):
            nonlocal response_started
            if message["type"] == "http.response.start":
                response_started = True
            await send(message)

        try:
            await self.app(scope, receive, send_tracking)
        except Exception as e:
            logger.exception(f"❌ Unhandled error on {scope.get('path')}")
            if response_started:
                raise
            response = JSONResponse(
                status_code=500, content={"detail": f"Internal server error: {e}"}
            )
            await response(scope, receive, send)


# The app runs on the user's own machine and its images may be confidential.
# - Host check: only requests addressed to localhost are served, which blocks
#   DNS-rebinding attacks (a web page making the browser call this server under
#   another host name). PD_ALLOWED_HOSTS widens it (set by `--host`).
# - No CORS: the UI is served by this same server (same origin; in dev, through the
#   Vite proxy), so other web sites cannot read the API's answers.
LOCAL_HOSTS = ["localhost", "127.0.0.1", "[::1]"]
ALLOWED_HOSTS = [
    h.strip() for h in os.environ.get("PD_ALLOWED_HOSTS", "").split(",") if h.strip()
] or LOCAL_HOSTS

app.add_middleware(JSONErrorMiddleware)
app.add_middleware(TrustedHostMiddleware, allowed_hosts=ALLOWED_HOSTS)


def serialize_header(header: fits.Header) -> Dict[str, Any]:
    """Convertit un Header Astropy en un dict sérialisable en JSON."""
    header_dict = {}
    for key, value in header.items():
        if key in ("COMMENT", "HISTORY"):
            # Gérer les listes de commentaires/historique
            header_dict[key] = list(value)
        else:
            # str() gère les types non-JSON comme 'Undefined'
            header_dict[key] = str(value)
    return header_dict


SUPPORTED_IMAGE_EXTENSIONS = (".fits", ".fit", ".npy")


def read_image_arrays(
    filename: str, content: bytes
) -> List[Tuple[Optional[int], np.ndarray, Dict[str, Any]]]:
    """Image arrays of a FITS or .npy file, as (hdu_index, data, header) tuples.

    ``hdu_index`` is None for a .npy file, which has no HDU.
    """
    if filename.lower().endswith(".npy"):
        data = np.load(io.BytesIO(content), allow_pickle=False)
        if data.dtype.kind not in "biuf":
            raise ValueError(f"unsupported .npy dtype {data.dtype}")
        return [(None, data, {})]

    arrays = []
    with fits.open(io.BytesIO(content)) as hdul:
        for hdu_index, hdu in enumerate(hdul):
            if hdu.is_image and hdu.data is not None:
                arrays.append((hdu_index, hdu.data, serialize_header(hdu.header)))
    return arrays


def source_name(filename: str, hdu_index: Optional[int]) -> str:
    return filename if hdu_index is None else f"{filename} [HDU {hdu_index}]"


async def load_flexible_image_collection(
    files: List[UploadFile],
) -> Tuple[List[np.ndarray], List[Dict[str, Any]], Optional[str]]:
    """
    Charge les images FITS / .npy de manière flexible.

    Charge de 1 à 10 images 2D à partir de n'importe quelle combinaison de
    fichiers, HDUs, ou cubes 3D. Le minimum de 2 images concerne le jeu complet :
    il est vérifié au calcul (compute.validate_geometry).

    Retourne : (liste_images, liste_infos, message_warning)
    """

    images_list = []
    info_list = []  # Pour stocker le header et la source
    warning = None

    # Limites
    MAX_IMAGES = compute.MAX_IMAGES
    MIN_IMAGE_SIZE = 16

    # 1. Boucler sur chaque fichier envoyé
    for file in files:
        filename = file.filename or ""
        if not filename.lower().endswith(SUPPORTED_IMAGE_EXTENSIONS):
            logger.warning(f"Fichier ignoré (extension non supportée): {filename}")
            continue

        content = await file.read()

        try:
            arrays = read_image_arrays(filename, content)
        except Exception as e:
            logger.error(f"Erreur à la lecture de {filename}: {e}")
            raise HTTPException(
                status_code=400, detail=f"{filename} could not be read: {e}"
            )

        # 2. Boucler sur chaque HDU (un seul pour .npy) : cube 3D (N, H, W) ou image 2D (H, W)
        for hdu_index, data, header in arrays:
            source = source_name(filename, hdu_index)
            if data.ndim == 3:
                # Same rule as the core (check_image_format): the image index is
                # the first and smallest axis. A (H, W, n) cube would otherwise be
                # read as H images of W x n pixels.
                if data.shape[0] != min(data.shape):
                    raise HTTPException(
                        status_code=400,
                        detail=(
                            f"{source}: cube of shape {data.shape} "
                            "(numpy order). The image index must be the first and "
                            "smallest axis, i.e. (n_images, H, W); this cube looks "
                            "like (H, W, n_images). Reorder its axes before uploading."
                        ),
                    )
                frames = list(data)
            elif data.ndim == 2:
                frames = [data]
            else:
                logger.warning(
                    f"{source} ignored: {data.ndim}D data {data.shape}"
                )
                continue
            if min(data.shape[-2:]) < MIN_IMAGE_SIZE:
                raise HTTPException(
                    status_code=400,
                    detail=(
                        f"{source}: images of {data.shape[-2]}x"
                        f"{data.shape[-1]} pixels are too small (minimum "
                        f"{MIN_IMAGE_SIZE}x{MIN_IMAGE_SIZE})."
                    ),
                )
            logger.info(
                f"Fichier {source}: {len(frames)} image(s) {data.shape}"
            )

            for frame in frames:
                if len(images_list) >= MAX_IMAGES:
                    warning = f"Limit of {MAX_IMAGES} images reached: the following images were ignored."
                    break

                images_list.append(frame)
                info_list.append(
                    {
                        "source_file": filename,
                        "source_hdu_index": hdu_index,
                        "header": header,
                    }
                )

            if warning:
                break  # Sortir de la boucle des HDUs
        if warning:
            break  # Sortir de la boucle des Fichiers

    if not images_list:
        names = ", ".join(file.filename or "" for file in files)
        raise HTTPException(
            status_code=400,
            detail=(
                f"{names}: no image found "
                f"(supported files: {', '.join(SUPPORTED_IMAGE_EXTENSIONS)})."
            ),
        )

    logger.info(f"Chargement terminé. {len(images_list)} images collectées.")
    return images_list, info_list, warning



@app.get("/api/health")
async def health():
    return {"status": "ok", "app": "phase-diversity-app", "version": __version__}


@app.get("/api/version")
async def version_info(refresh: bool = False):
    """
    Installed versions, where the core comes from, and the latest release on PyPI.

    PyPI is asked once per server run, and again with ``refresh=true``. ``update_check`` is
    "ok", "unreachable" (offline) or "disabled" (--no-update-check); ``latest_app`` is then None.
    """
    check = await run_in_threadpool(check_release, refresh)
    location = core_location()
    return {
        "app": __version__,
        "core": core_version(),
        "core_path": location["path"],
        "core_local_copy": location["local_copy"],
        "latest_app": check.latest,
        "update_check": check.status,
        "update_command": update_command(),
    }


@app.post(
    "/api/parse-images", response_model=None
)  # response_model=None pour flexibilité
async def parse_images(files: List[UploadFile] = File(...)):
    """
    Charge une collection d'images FITS ou .npy (de 1 à 10) pour la diversité de phase.
    Retourne la pile d'images 3D, les statistiques globales, et les métadonnées
    (source_file, source_hdu_index, header) pour chaque image.
    """
    try:
        # 1. Charger la collection
        images_list, info_list, warning = await load_flexible_image_collection(files)

        # 2. Valider la cohérence des dimensions (H, W)
        # C'est crucial pour la diversité de phase
        first_shape = images_list[0].shape
        shape_consistent = True
        for img in images_list[1:]:
            if img.shape != first_shape:
                shape_consistent = False
                logger.warning(
                    f"Incohérence de dimensions: {first_shape} vs {img.shape}"
                )
                # Selon vos besoins, vous pourriez vouloir lever une erreur ici
                # raise HTTPException(400, "Toutes les images doivent avoir les mêmes dimensions (H, W)")

        # 3. Empiler (Stack) en un seul tableau 3D
        try:
            img_collection = np.array(images_list)
        except ValueError as e:
            # Cette erreur se produit si les formes ne sont vraiment pas compatibles
            raise HTTPException(
                status_code=400,
                detail=f"Cannot stack the images (inconsistent dimensions): {e}",
            )

        original_dtype = img_collection.dtype.name  # without the byte order of FITS

        # NaN / inf pixels cannot be fitted (nor serialised to JSON)
        if img_collection.dtype.kind == "f":
            names = [
                source_name(info["source_file"], info["source_hdu_index"])
                for info in info_list
            ]
            try:
                compute.check_finite(img_collection, names)
            except compute.ComputeError as e:
                raise HTTPException(status_code=e.status, detail=e.detail)

        # 4. Conversion et Traitement
        img_collection_float = img_collection.astype(np.float64)
        logger.info(
            f"Collection créée: {img_collection_float.shape}, convertie de {original_dtype} à float64"
        )

        # 5. Préparer la réponse

        # 5a. Statistiques Globales
        stats = {
            "shape": list(img_collection_float.shape),
            "min": float(img_collection_float.min()),
            "max": float(img_collection_float.max()),
            "mean": float(img_collection_float.mean()),
            "std": float(img_collection_float.std()),
            "original_dtype": original_dtype,
            "shape_consistent": shape_consistent,
        }

        # 5b. Informations par image (Métadonnées seulement)
        # Pas de génération de thumbnails - le frontend utilisera Plotly
        processed_image_info = info_list

        logger.info(
            f"Métadonnées préparées pour {len(processed_image_info)} images."
        )

        # 6. Retourner la réponse finale
        return {
            "images": img_collection_float.tolist(),  # Le gros tableau de données
            "stats": stats,
            "image_info": processed_image_info,
            "warning": warning,
        }

    except HTTPException:
        raise  # Renvoyer les erreurs 4xx gérées
    except Exception as e:
        logger.error(f"❌ Erreur inattendue lors du parsing: {str(e)}")
        raise HTTPException(status_code=500, detail=str(e))


async def run_job(kind: str, payload: Dict[str, Any], http_request: Request) -> JSONResponse:
    """Run a computation in a worker process and build the JSON response off the loop."""
    status, body = await jobs.run(
        kind,
        payload,
        on_log=core_log,
        job_id=payload.get("job_id"),
        is_disconnected=http_request.is_disconnected,
    )
    if status != 200:
        logger.warning(f"⚠️  {kind} {status}: {body.get('detail')}")
    elif payload.get("job_id"):
        body["job_id"] = payload["job_id"]
    # Serialising large result arrays takes time: keep it off the event loop
    return await run_in_threadpool(JSONResponse, status_code=status, content=body)


def request_payload(request: BaseModel) -> Dict[str, Any]:
    """Plain-dict payload for a worker process (images as an ndarray: faster to pickle)."""
    payload = request.model_dump()
    payload["images"] = np.asarray(payload["images"], dtype=np.float64)
    return payload


JOB_RESPONSES = {
    400: {"description": "Invalid input, inconsistent request or memory cap exceeded"},
    409: {
        "description": (
            "code='confirmation_required': the core asks for a confirmation (its message "
            "in 'warnings'), resend with force=true to run anyway; code='cancelled': the "
            "job was cancelled (POST /api/jobs/{job_id}/cancel or client disconnected); "
            "code='basis_mismatch': config.initial_basis_fingerprint differs from the "
            "current setup's modal basis (\"Continue from run\" with a changed setup)"
        )
    },
}


@app.post("/api/preview-config", responses=JOB_RESPONSES)
async def preview_config(request: PreviewConfigRequest, http_request: Request):
    """
    Preview optical configuration - stateless endpoint.

    Creates Opticsetup instance with images + config and returns pupil previews,
    validation info, and warnings WITHOUT running search_phase. The core's
    confirmation prompts are auto-accepted and returned in ``warnings``;
    the server memory cap still applies (400). Runs in a worker process.
    """
    logger.info("🔍 Previewing optical configuration...")
    payload = await run_in_threadpool(request_payload, request)
    return await run_job("preview", payload, http_request)


@app.post("/api/search-phase", responses=JOB_RESPONSES)
async def search_phase(request: SearchPhaseRequest, http_request: Request):
    """
    Complete phase diversity search - stateless endpoint.

    Receives images + optical config + search flags, creates Opticsetup instance,
    runs search_phase, and returns all results in one response, with
    non-blocking warnings from the core in ``warnings``. Runs in a worker
    process (the server stays responsive, the core's output is streamed to
    /ws/logs in real time); cancel it with POST /api/jobs/{job_id}/cancel.

    This endpoint does NOT store anything - it's a pure compute function.
    Frontend is responsible for storing the results.
    """
    payload = await run_in_threadpool(request_payload, request)
    return await run_job("search", payload, http_request)


@app.get("/api/jobs")
async def list_jobs():
    """Computations currently queued or running."""
    return {"max_jobs": jobs.max_jobs, "jobs": [job.info() for job in jobs.jobs.values()]}


@app.post("/api/jobs/{job_id}/cancel")
async def cancel_job(job_id: str):
    """
    Cancel a queued or running computation (its request then returns 409 'cancelled').

    404 if the job is not known: either it is finished, or its request is still being
    received, in which case it is cancelled as soon as it arrives.
    """
    if not JOB_ID_PATTERN.match(job_id):
        raise HTTPException(status_code=404, detail="Invalid job id")
    if not jobs.cancel(job_id):
        raise HTTPException(status_code=404, detail=f"No running job {job_id}")
    return {"job_id": job_id, "cancelled": True}


@app.websocket("/ws/logs")
async def websocket_logs(websocket: WebSocket):
    """
    WebSocket endpoint for streaming logs in real-time.
    """
    # Browsers do not apply CORS to WebSockets: refuse pages from other sites
    # (they could otherwise read the computation logs).
    origin = websocket.headers.get("origin")
    if origin and not _origin_allowed(origin):
        await websocket.close(code=1008)
        return
    await websocket.accept()
    active_websockets.append(websocket)
    logger.info(f"🔌 WebSocket connected. Active connections: {len(active_websockets)}")

    # Send a welcome message - this is a SYSTEM message, not CORE
    await websocket.send_text(
        f"{log_timestamp(time.time())}|✅ Connected to Phase Diversity Backend"
    )

    try:
        while True:
            # Keep connection alive and allow client to send pings
            await websocket.receive_text()
    except Exception as e:
        logger.info(f"🔌 WebSocket disconnected: {str(e)}")
    finally:
        if websocket in active_websockets:
            active_websockets.remove(websocket)


def _origin_allowed(origin: str) -> bool:
    if "*" in ALLOWED_HOSTS:
        return True
    hostname = urlsplit(origin).hostname or ""
    return hostname in {h.strip("[]") for h in ALLOWED_HOSTS}


# --- Frontend (built React app, shipped inside the package) -------------------
# Registered last: the API, /ws and /docs routes above take precedence.
STATIC_DIR = Path(__file__).resolve().parent / "static"


@app.get("/{path:path}", include_in_schema=False)
async def frontend(path: str):
    if path.startswith(("api/", "ws/")):
        raise HTTPException(status_code=404, detail="Not found")
    index = STATIC_DIR / "index.html"
    if not index.is_file():
        raise HTTPException(
            status_code=404,
            detail="The web interface is not built (development checkout): run "
            "`npm run build` in frontend/, or use the Vite dev server (scripts/dev.sh).",
        )
    candidate = (STATIC_DIR / path).resolve()
    if candidate != index and candidate.is_file() and candidate.is_relative_to(STATIC_DIR):
        return FileResponse(candidate)
    if path.startswith("assets/"):
        raise HTTPException(status_code=404, detail="Not found")
    # Client-side routes (/upload, /setup, ...) are handled by React Router
    # no-cache: after an upgrade, the browser must not reuse the previous version's page
    return FileResponse(index, headers={"Cache-Control": "no-cache"})
