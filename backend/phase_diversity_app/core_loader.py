"""
Import Eric Gendron's phase-diversity core (the ``phase-diversity`` package).

The core calls ``matplotlib.pyplot`` (and ``plt.ion()``) at import time, so the
non-interactive Agg backend is selected first: the server never opens a window.
The core itself is used unmodified.

Every module of the app (and the worker processes) imports the core through
this module: ``from .core_loader import div``.
"""

import os

os.environ["MPLBACKEND"] = "Agg"
from pathlib import Path  # noqa: E402

import matplotlib  # noqa: E402

matplotlib.use("Agg", force=True)

try:
    from phase_diversity import diversity as div  # noqa: E402
    from phase_diversity import zernike as zer  # noqa: E402
except ImportError as e:  # pragma: no cover - depends on the environment
    raise ImportError(
        "The phase-diversity core is not installed in this Python environment. "
        "Install it with: pip install phase-diversity"
    ) from e


def core_version() -> str:
    """Installed version of the core package ("unknown" if not installed with pip)."""
    from importlib.metadata import PackageNotFoundError, version

    try:
        return version("phase-diversity")
    except PackageNotFoundError:
        return "unknown"


def core_location() -> dict:
    """Folder the core is imported from, and whether it is a local working copy.

    A modified copy has the same version number as the released package: only the
    folder tells them apart (`pip install -e` imports the core from its own folder).
    """
    folder = Path(div.__file__).resolve().parent
    installed = {"site-packages", "dist-packages"} & set(folder.parts)
    return {"path": str(folder), "local_copy": not installed}


__all__ = ["div", "zer", "core_version", "core_location"]
