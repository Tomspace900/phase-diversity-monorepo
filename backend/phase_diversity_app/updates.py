"""
Is a newer release of phase-diversity-app available on PyPI?

One small HTTPS request to pypi.org (no data about the user or their images is
sent), at most once per server run, with a short timeout: offline machines just
get ``None``. Disabled with PD_NO_UPDATE_CHECK=1 (`--no-update-check`).
"""

import json
import os
import shlex
import sys
import urllib.request
from functools import lru_cache
from pathlib import Path
from typing import Optional

PYPI_URL = "https://pypi.org/pypi/phase-diversity-app/json"


@lru_cache(maxsize=1)
def latest_release() -> Optional[str]:
    if os.environ.get("PD_NO_UPDATE_CHECK"):
        return None
    try:
        with urllib.request.urlopen(PYPI_URL, timeout=3) as response:
            return json.load(response)["info"]["version"]
    except Exception:
        return None


def is_newer(a: str, b: str) -> bool:
    """True if version a > version b (numeric dot-separated parts)."""
    try:
        return [int(x) for x in a.split(".")] > [int(x) for x in b.split(".")]
    except ValueError:
        return False


def update_command() -> str:
    """Command that updates this very installation, whatever `pip` is in the PATH."""
    if (Path(sys.prefix) / "pipx_metadata.json").exists():
        return "pipx upgrade phase-diversity-app"
    if (Path(sys.prefix) / "uv-receipt.toml").exists():
        return "uv tool upgrade phase-diversity-app"
    return f"{shlex.quote(sys.executable)} -m pip install -U phase-diversity-app"
