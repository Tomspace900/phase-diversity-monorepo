"""
Is a newer release of phase-diversity-app available on PyPI?

One small HTTPS request to pypi.org (no data about the user or their images is
sent), at most once per server run, with a short timeout: offline machines just
get ``None``. Disabled with PD_NO_UPDATE_CHECK=1 (`--no-update-check`).
"""

import json
import os
import urllib.request
from functools import lru_cache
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
