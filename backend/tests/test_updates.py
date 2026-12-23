#!/usr/bin/env python3
"""
Checks of the update check (updates.py) and of GET /api/version, without any network access.

Run from the repository root:  python backend/tests/test_updates.py
"""
import asyncio
import io
import json
import os
import sys
from pathlib import Path
from unittest import mock

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
os.environ.pop("PD_NO_UPDATE_CHECK", None)

from phase_diversity_app import updates  # noqa: E402
from phase_diversity_app.main import version_info  # noqa: E402


def pypi(*answers):
    """PyPI giving these versions one after the other (None = unreachable)."""
    updates._last_check = None
    effects = [
        OSError("offline") if v is None else io.BytesIO(json.dumps({"info": {"version": v}}).encode())
        for v in answers
    ]
    return mock.patch("urllib.request.urlopen", side_effect=effects)


def test_asks_pypi_once_then_only_on_request():
    with pypi("1.0.0", "1.1.0") as urlopen:
        assert updates.check_release() == ("ok", "1.0.0")
        assert updates.check_release() == ("ok", "1.0.0")
        assert urlopen.call_count == 1
        assert updates.check_release(refresh=True) == ("ok", "1.1.0")
        assert updates.check_release() == ("ok", "1.1.0")
        assert urlopen.call_count == 2


def test_a_failure_is_said_and_can_be_retried():
    with pypi(None, "1.1.0"):
        assert updates.check_release() == ("unreachable", None)
        assert updates.check_release() == ("unreachable", None)
        assert updates.check_release(refresh=True) == ("ok", "1.1.0")


def test_disabled_never_asks():
    with pypi("1.0.0") as urlopen, mock.patch.dict(os.environ, PD_NO_UPDATE_CHECK="1"):
        assert updates.check_release(refresh=True) == ("disabled", None)
        assert urlopen.call_count == 0


def test_api_version():
    with pypi(None, "9.9.9"):
        first = asyncio.run(version_info())
        assert (first["update_check"], first["latest_app"]) == ("unreachable", None)
        again = asyncio.run(version_info(refresh=True))
        assert (again["update_check"], again["latest_app"]) == ("ok", "9.9.9")
        assert again["update_command"]


if __name__ == "__main__":
    for name, test in list(globals().items()):
        if name.startswith("test_"):
            test()
            print(f"OK {name}")
