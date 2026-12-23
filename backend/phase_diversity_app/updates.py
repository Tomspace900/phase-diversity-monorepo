"""
Is a newer release of phase-diversity-app available on PyPI?

One small HTTPS request to pypi.org (no data about the user or their images is
sent), once per server run and each time the user asks for it, with a short
timeout: offline machines just get ``None``. Disabled with PD_NO_UPDATE_CHECK=1 (`--no-update-check`).
"""

import json
import os
import shlex
import sys
import urllib.request
from pathlib import Path
from typing import Literal, NamedTuple, Optional

PYPI_URL = "https://pypi.org/pypi/phase-diversity-app/json"


class UpdateCheck(NamedTuple):
    status: Literal["ok", "unreachable", "disabled"]
    latest: Optional[str] = None


_last_check: Optional[UpdateCheck] = None


def check_release(refresh: bool = False) -> UpdateCheck:
    """Latest release on PyPI: the answer of the first check, unless ``refresh``."""
    global _last_check
    if os.environ.get("PD_NO_UPDATE_CHECK"):
        return UpdateCheck("disabled")
    if _last_check is None or refresh:
        try:
            with urllib.request.urlopen(PYPI_URL, timeout=3) as response:
                _last_check = UpdateCheck("ok", json.load(response)["info"]["version"])
        except Exception:
            _last_check = UpdateCheck("unreachable")
    return _last_check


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
