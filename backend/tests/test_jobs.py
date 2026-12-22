#!/usr/bin/env python3
"""
Checks of phase_diversity_app/jobs.py: a cancelled job always ends and frees its worker
slot, whatever it is doing (sending its result, waiting for a slot, not received yet).

Run from the repository root (pytest also collects the test_* functions):

    MPLBACKEND=Agg python backend/tests/test_jobs.py
"""
import asyncio
import sys
import time
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from phase_diversity_app import jobs as jobs_module  # noqa: E402


def fake_worker(kind, payload, writer):
    if payload["do"] == "die_while_sending":
        writer.send(("log", 0.0, "sending"))
        # Header of a 1 MB message, then nothing: a worker stopped in the middle of its result
        import os
        import struct

        os.write(writer.fileno(), struct.pack("!i", 1_000_000) + b"x" * 1000)
        time.sleep(60)
    elif payload["do"] == "sleep":
        time.sleep(60)
    writer.send(("done", 200, {"ok": True}))


def manager(max_jobs=1):
    m = jobs_module.JobManager()
    m.max_jobs = max_jobs
    return m


def run(scenario):
    real = jobs_module._worker_main
    jobs_module._worker_main = fake_worker
    try:
        return asyncio.run(asyncio.wait_for(scenario(), 30))
    finally:
        jobs_module._worker_main = real


def start(m, job_id, do, logs=None, **kw):
    on_log = lambda ts, line: logs is not None and logs.append(line)  # noqa: E731
    return asyncio.ensure_future(m.run("search", {"do": do}, on_log, job_id=job_id, **kw))


async def until(condition):
    while not condition():
        await asyncio.sleep(0.02)


def test_cancel_while_the_result_is_being_sent():
    async def scenario():
        m, logs = manager(), []
        task = start(m, "a", "die_while_sending", logs)
        await until(lambda: "sending" in logs)
        await asyncio.sleep(0.3)
        assert m.cancel("a")
        status, body = await asyncio.wait_for(task, 5)
        assert (status, body["code"]) == (409, "cancelled")
        assert (await asyncio.wait_for(start(m, "b", "return"), 10))[0] == 200  # slot free

    run(scenario)


def test_cancel_or_disconnect_while_queued():
    async def scenario():
        m = manager()
        first = start(m, "a", "sleep")
        await until(lambda: m.jobs["a"].started if "a" in m.jobs else False)

        queued = start(m, "b", "return")
        await asyncio.sleep(0.1)
        assert m.cancel("b")
        assert (await asyncio.wait_for(queued, 2))[1]["code"] == "cancelled"

        async def disconnected():
            return True

        gone = start(m, "c", "return", is_disconnected=disconnected)
        assert (await asyncio.wait_for(gone, 2))[1]["code"] == "cancelled"
        assert not first.done()

        m.cancel("a")
        await first
        assert (await start(m, "d", "return"))[0] == 200
        assert m._slots._value == 1  # no slot lost, none granted twice

    run(scenario)


def test_cancel_before_the_job_is_received():
    async def scenario():
        m = manager()
        assert not m.cancel("a")
        assert (await start(m, "a", "sleep"))[1]["code"] == "cancelled"
        # Cancelling a finished job must not cancel a later job
        assert (await start(m, "b", "return"))[0] == 200
        assert not m.cancel("b")
        assert (await start(m, "b", "return"))[0] == 200

    run(scenario)


if __name__ == "__main__":
    for name, fn in list(globals().items()):
        if name.startswith("test_") and callable(fn):
            fn()
            print(f"PASS {name}")
