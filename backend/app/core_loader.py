"""
Import Eric Gendron's phase-diversity core (git submodule ``app/core``) without
modifying it.

The core is a set of flat scripts (``import zernike``, ``from utilib import ...``)
that call ``matplotlib.pyplot`` at import time. Instead of patching the submodule
(the former ``build.sh`` sed patch), we:

- select the non-interactive Agg matplotlib backend before pyplot is imported;
- put the submodule directory on ``sys.path`` so its flat imports resolve;
- apply the temporary shims of ``core_shims.py`` (reproducible eigen bases).

Every backend module (and the worker processes) must import the core through
this module: ``from app.core_loader import div``.
"""

import os
import sys
from pathlib import Path

CORE_DIR = Path(__file__).resolve().parent / "core"

os.environ["MPLBACKEND"] = "Agg"
import matplotlib  # noqa: E402

matplotlib.use("Agg", force=True)

if not (CORE_DIR / "diversity.py").is_file():
    raise RuntimeError(
        f"Phase-diversity core not found in {CORE_DIR}. "
        "Run: git submodule update --init --recursive"
    )

if str(CORE_DIR) not in sys.path:
    sys.path.insert(0, str(CORE_DIR))

try:
    import diversity as div  # noqa: E402
    import zernike as zer  # noqa: E402,F401
    import utilib  # noqa: E402,F401
except ImportError as e:  # pragma: no cover - depends on the local checkout
    if "relative import" in str(e):
        raise RuntimeError(
            f"{CORE_DIR / 'diversity.py'} still carries the old local sed patch "
            "(relative imports). Restore the upstream file with: "
            "git -C backend/app/core checkout -- diversity.py  (or run scripts/setup.sh)"
        ) from e
    raise

# Reproducible eigen bases until upstream fixes eigsh/eigh (see core_shims.py).
# Applied here so that every process importing the core (server, fork server,
# job workers, tools) gets it.
from app import core_shims  # noqa: E402

core_shims.apply(div)

__all__ = ["div", "zer", "utilib", "CORE_DIR"]
