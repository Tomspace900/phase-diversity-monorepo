#!/usr/bin/env python3
"""
Checks of the port test and URL of the `phase-diversity-app` command (cli.py).

Run from the repository root:  python backend/tests/test_cli.py
"""
import shlex
import socket
import sys
import tempfile
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from phase_diversity_app.cli import _browser_host, _port_is_free  # noqa: E402
from phase_diversity_app.updates import is_newer, update_command  # noqa: E402


def listen(host, family=socket.AF_INET):
    server = socket.socket(family, socket.SOCK_STREAM)
    server.setsockopt(socket.SOL_SOCKET, socket.SO_REUSEADDR, 1)
    server.bind((host, 0))
    server.listen()
    return server, server.getsockname()[1]


def test_used_port_is_detected():
    for host in ("127.0.0.1", "0.0.0.0"):
        server, port = listen(host)
        with server:
            assert not _port_is_free("127.0.0.1", port), host
        assert _port_is_free("127.0.0.1", port), host


def test_port_is_free_just_after_the_server_stopped():
    server, port = listen("127.0.0.1")
    client = socket.create_connection(("127.0.0.1", port))
    connection, _ = server.accept()
    connection.close()  # closed by the server first: its side stays in TIME_WAIT
    client.close()
    server.close()
    assert _port_is_free("127.0.0.1", port)


def test_ipv6_hosts():
    try:
        server, port = listen("::1", socket.AF_INET6)
    except OSError:
        print("no IPv6 on this machine: skipped")
        return
    with server:
        assert not _port_is_free("::1", port)
    assert _port_is_free("::1", port) and _port_is_free("::", port)


def test_browser_host():
    expected = {"127.0.0.1": "127.0.0.1", "localhost": "127.0.0.1", "0.0.0.0": "127.0.0.1",
                "::1": "[::1]", "::": "[::1]", "fe80::1": "[fe80::1]", "192.168.1.10": "192.168.1.10"}
    assert {host: _browser_host(host) for host in expected} == expected


def test_update_command_matches_the_installation():
    original = sys.prefix
    try:
        for marker, expected in (("pipx_metadata.json", "pipx upgrade phase-diversity-app"),
                                 ("uv-receipt.toml", "uv tool upgrade phase-diversity-app"),
                                 (None, f"{shlex.quote(sys.executable)} -m pip install -U phase-diversity-app")):
            with tempfile.TemporaryDirectory() as folder:
                if marker:
                    (Path(folder) / marker).touch()
                sys.prefix = folder
                assert update_command() == expected
    finally:
        sys.prefix = original


def test_is_newer():
    assert is_newer("0.1.10", "0.1.9") and is_newer("0.2", "0.1.9")
    assert not is_newer("0.1.2", "0.1.2") and not is_newer("0.1.1", "0.1.2") and not is_newer("0.2rc1", "0.1")


if __name__ == "__main__":
    for name, fn in list(globals().items()):
        if name.startswith("test_") and callable(fn):
            fn()
            print(f"PASS {name}")
