"""
`phase-diversity-app` command: start the local server and open the browser.

    phase-diversity-app                 # http://127.0.0.1:8765, opens the browser
    phase-diversity-app --port 9000 --no-browser

The server only listens on this machine (127.0.0.1) unless --host is given.
"""

import argparse
import json
import os
import socket
import sys
import threading
import time
import urllib.request
import webbrowser

from . import __version__

DEFAULT_PORT = 8765


def _browser_host(host: str) -> str:
    """Host to put in the URL opened on this machine for a listening address."""
    if host in ("127.0.0.1", "localhost", "0.0.0.0"):
        return "127.0.0.1"
    if host in ("::1", "::"):  # "::" listens on IPv6 only (asyncio sets IPV6_V6ONLY)
        return "[::1]"
    return f"[{host}]" if ":" in host else host


def _port_is_free(host: str, port: int) -> bool:
    # A server listening on all interfaces does not prevent the bind below on macOS
    try:
        with socket.create_connection((_browser_host(host).strip("[]"), port), timeout=0.5):
            return False
    except OSError:
        pass
    try:
        addresses = socket.getaddrinfo(host, port, type=socket.SOCK_STREAM, flags=socket.AI_PASSIVE)
        for family, kind, proto, _, address in addresses:
            with socket.socket(family, kind, proto) as s:
                if os.name == "posix":
                    # As the server does: connections left in TIME_WAIT by the previous
                    # run do not count. On Windows the option would hide a used port.
                    s.setsockopt(socket.SOL_SOCKET, socket.SO_REUSEADDR, 1)
                s.bind(address)
    except OSError:
        return False
    return True


def _running_app_version(url: str):
    """Version of a phase-diversity-app already answering at url, else None."""
    try:
        with urllib.request.urlopen(f"{url}/api/health", timeout=1) as response:
            body = json.load(response)
    except Exception:
        return None
    return body.get("version") if body.get("app") == "phase-diversity-app" else None


def _style(text: str, code: str) -> str:
    """ANSI style, in a terminal only."""
    if not sys.stdout.isatty() or os.environ.get("NO_COLOR") or os.environ.get("TERM") == "dumb":
        return text
    return f"\033[{code}m{text}\033[0m"


def _open_browser(url: str) -> None:
    try:
        opened = webbrowser.open(url)
    except Exception:  # noqa: BLE001 - the address is printed anyway
        opened = False
    if opened:
        print("  Opened in your browser.")
    else:
        print("  Your browser could not be opened: copy the address above into it.")


def _welcome_when_ready(url: str, open_browser: bool) -> None:
    """Once the server answers: print where it is, open the browser, mention an update."""

    def welcome() -> None:
        from .core_loader import core_location, core_version
        from .updates import check_release, is_newer, update_command

        for _ in range(100):  # up to ~20 s
            if _running_app_version(url):
                break
            time.sleep(0.2)
        else:
            return
        core = core_location()
        source = f"local copy: {core['path']}" if core["local_copy"] else "installed package"
        print(f"\n  {_style('Phase Diversity is ready', '1;32')}\n")
        print(f"  Address    {_style(url, '1;36')}")
        print(f"  Interface  {__version__}")
        print(f"  Algorithm  {core_version()} ({source})\n")
        if open_browser:
            _open_browser(url)
        print("  Keep this terminal open while you work. Press Ctrl+C to stop.\n", flush=True)
        latest = check_release().latest
        if latest and is_newer(latest, __version__):
            print(f"  {_style(f'Version {latest} is available.', '1;33')} To update, stop the app and run:")
            print(f"  {update_command()}\n", flush=True)

    threading.Thread(target=welcome, daemon=True).start()


def parse_args(argv=None) -> argparse.Namespace:
    parser = argparse.ArgumentParser(
        prog="phase-diversity-app",
        description="Web interface for Eric Gendron's phase-diversity algorithm. "
        "Starts a local server and opens it in your browser.",
    )
    parser.add_argument(
        "--port", type=int, default=DEFAULT_PORT, help=f"port (default {DEFAULT_PORT})"
    )
    parser.add_argument(
        "--host",
        default="127.0.0.1",
        help="interface to listen on (default 127.0.0.1: this machine only). "
        "Anything else exposes the app and your images to the network.",
    )
    parser.add_argument(
        "--no-browser", action="store_true", help="do not open the browser"
    )
    parser.add_argument(
        "--max-jobs",
        type=int,
        help="computations run at the same time (default 2)",
    )
    parser.add_argument(
        "--max-memory-gb",
        type=float,
        help="memory cap of one computation, in GB (default 4)",
    )
    parser.add_argument(
        "--no-update-check",
        action="store_true",
        help="do not ask PyPI whether a newer version exists",
    )
    parser.add_argument(
        "--verbose", action="store_true", help="show the server's request logs"
    )
    parser.add_argument("--version", action="version", version=f"%(prog)s {__version__}")
    return parser.parse_args(argv)


def main(argv=None) -> int:
    args = parse_args(argv)
    local = args.host in ("127.0.0.1", "localhost", "::1")
    url = f"http://{_browser_host(args.host)}:{args.port}"

    if not _port_is_free(args.host, args.port):
        running = _running_app_version(url)
        if running:
            print(f"\n  Phase Diversity {running} is already running: {_style(url, '1;36')}")
            if not args.no_browser:
                _open_browser(url)
            return 0
        print(
            f"Port {args.port} is used by another program. "
            f"Choose another one, e.g.: phase-diversity-app --port {args.port + 1}\n"
            "(Sessions are stored by the browser per address: with another port "
            "you will not see the sessions saved on this one.)",
            file=sys.stderr,
        )
        return 1

    # Read by the server modules at import time: set before importing them
    if args.max_jobs is not None:
        os.environ["PD_MAX_JOBS"] = str(args.max_jobs)
    if args.max_memory_gb is not None:
        os.environ["PD_MAX_MEMORY_GB"] = str(args.max_memory_gb)
    os.environ.setdefault("PD_LOG_LEVEL", "INFO" if args.verbose else "WARNING")
    if args.no_update_check:
        os.environ["PD_NO_UPDATE_CHECK"] = "1"
    if not local:
        os.environ.setdefault("PD_ALLOWED_HOSTS", "*")
        print(
            f"WARNING: listening on {args.host}: anyone who can reach this machine "
            "can use the app and see the computations.",
            file=sys.stderr,
        )

    print("Starting Phase Diversity...", flush=True)  # the first start can take a few seconds
    import uvicorn

    from .main import app

    _welcome_when_ready(url, open_browser=not args.no_browser)
    uvicorn.run(app, host=args.host, port=args.port, log_level="info" if args.verbose else "warning")
    print("\nPhase Diversity stopped. Your sessions are kept in your browser.")
    return 0


if __name__ == "__main__":
    sys.exit(main())
