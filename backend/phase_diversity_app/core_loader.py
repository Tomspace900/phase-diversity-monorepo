"""
Import Eric Gendron's phase-diversity core (the ``phase-diversity`` package).

The core calls ``matplotlib.pyplot`` (and ``plt.ion()``) at import time, so the
non-interactive Agg backend is selected first: the server never opens a window.
The temporary shims of ``core_shims.py`` (reproducible eigen bases) are applied
on import.

Every module of the app (and the worker processes) imports the core through
this module: ``from .core_loader import div``.
"""

import os

os.environ["MPLBACKEND"] = "Agg"
import matplotlib  # noqa: E402

matplotlib.use("Agg", force=True)

try:
    from phase_diversity import diversity as div  # noqa: E402
    from phase_diversity import utilib, zernike as zer  # noqa: E402
except ImportError as e:  # pragma: no cover - depends on the environment
    raise ImportError(
        "The phase-diversity core is not installed in this Python environment. "
        "Install it with: pip install phase-diversity"
    ) from e

# Reproducible eigen bases until upstream fixes eigsh/eigh (see core_shims.py).
# Applied here so that every process importing the core (server, fork server,
# job workers, tools) gets it.
from . import core_shims  # noqa: E402

core_shims.apply(div)


def core_version() -> str:
    """Installed version of the core package ("unknown" if not installed with pip)."""
    from importlib.metadata import PackageNotFoundError, version

    try:
        return version("phase-diversity")
    except PackageNotFoundError:
        return "unknown"


__all__ = ["div", "zer", "utilib", "core_version"]
