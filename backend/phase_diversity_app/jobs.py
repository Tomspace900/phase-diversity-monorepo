"""
Run core computations in worker processes, off the asyncio event loop.

- One child process per job (``forkserver`` start method where available: the
  core, numpy and matplotlib are preloaded once in the fork server, so a job
  starts in milliseconds; ``spawn`` elsewhere, e.g. Windows). A separate
  process gives per-job isolation of stdout and of the core's global state
  (pyplot figures), keeps the server responsive, and makes
  cancellation a simple ``terminate()``.
- The worker streams the core's stdout lines through a ``multiprocessing``
  pipe; a pump thread hands them to the event loop as they arrive (real-time
  WebSocket logs), followed by the final ``(status, body)``.
- At most ``PD_MAX_JOBS`` (default 2) computations run at once; the others wait.
"""

import asyncio
import logging
import multiprocessing as mp
import os
import re
import threading
import time
import traceback
import uuid
from collections import deque
from dataclasses import dataclass, field
from typing import Any, Awaitable, Callable, Dict, Optional, Tuple

logger = logging.getLogger(__name__)

JOB_ID_PATTERN = re.compile(r"^[A-Za-z0-9_-]{1,64}$")

OnLog = Callable[[float, str], None]
Result = Tuple[int, Dict[str, Any]]

EARLY_CANCEL_TTL_S = 600
MAX_EARLY_CANCELS = 100


_BLAS_THREAD_VARS = ("OMP_NUM_THREADS", "OPENBLAS_NUM_THREADS", "MKL_NUM_THREADS")


def _mp_context(max_jobs: int):
    # Share the cores between concurrent jobs instead of letting each job's BLAS
    # use them all (oversubscription made 2 parallel runs slower than 2 serial
    # ones). Read by numpy when the fork server / spawned workers start.
    threads = str(max(1, (os.cpu_count() or 1) // max_jobs))
    for var in _BLAS_THREAD_VARS:
        os.environ.setdefault(var, threads)
    method = os.environ.get("PD_MP_START_METHOD")
    if not method:
        method = "forkserver" if "forkserver" in mp.get_all_start_methods() else "spawn"
    ctx = mp.get_context(method)
    if method == "forkserver":
        # Imported once in the fork server, inherited by every job
        ctx.set_forkserver_preload(["phase_diversity_app.compute"])
    return ctx


def _worker_main(kind: str, payload: Dict[str, Any], writer) -> None:
    """Entry point of a job process: run the computation, stream logs, send the result."""
    logging.basicConfig(
        level=os.environ.get("PD_LOG_LEVEL", "INFO"),
        format="%(asctime)s - worker %(process)d - %(levelname)s - %(message)s",
    )
    from . import compute  # matplotlib Agg + core, see core_loader

    def emit(line: str) -> None:
        writer.send(("log", time.time(), line))

    try:
        runner = compute.run_preview if kind == "preview" else compute.run_search
        writer.send(("done", 200, runner(payload, emit)))
    except compute.ComputeError as e:
        writer.send(("done", e.status, e.body()))
    except MemoryError:
        writer.send(
            (
                "done",
                500,
                {
                    "detail": "The computation ran out of memory. Reduce the computation "
                    "size N, the number of images or use the zernike basis.",
                    "code": "out_of_memory",
                },
            )
        )
    except Exception as e:  # noqa: BLE001 - reported to the client
        traceback.print_exc()
        writer.send(("done", 500, {"detail": f"Computation failed: {type(e).__name__}: {e}"}))


@dataclass
class Job:
    id: str
    kind: str
    created: float = field(default_factory=time.time)
    started: Optional[float] = None
    process: Any = None
    cancel_reason: Optional[str] = None

    def cancel(self, reason: str) -> None:
        if self.cancel_reason is None:
            self.cancel_reason = reason
        p = self.process
        if p is not None and p.is_alive():
            logger.info(f"🛑 Cancelling job {self.id} ({reason})")
            p.terminate()

    def info(self) -> Dict[str, Any]:
        return {
            "job_id": self.id,
            "kind": self.kind,
            "state": "running" if self.started else "queued",
            "age_s": round(time.time() - self.created, 1),
        }


def _pump(reader, loop, future, on_log: OnLog) -> None:
    """Thread: forward the worker's messages to the event loop until the job ends."""

    def finish(result) -> None:
        loop.call_soon_threadsafe(lambda: future.done() or future.set_result(result))

    with reader:
        while True:
            try:
                item = reader.recv()
            except (EOFError, OSError):  # the process is gone, possibly in the middle of a message
                finish(None)
                return
            if item[0] == "log":
                loop.call_soon_threadsafe(on_log, item[1], item[2])
            else:
                finish((item[1], item[2]))
                return


class JobManager:
    def __init__(self) -> None:
        self.jobs: Dict[str, Job] = {}
        self.max_jobs = max(1, int(os.environ.get("PD_MAX_JOBS", "2")))
        self._ctx = None
        self._slots: Optional[asyncio.Semaphore] = None
        self._finished: deque = deque(maxlen=100)
        self._early_cancels: Dict[str, float] = {}

    def _context(self):
        if self._ctx is None:
            self._ctx = _mp_context(self.max_jobs)
        return self._ctx

    def cancel(self, job_id: str) -> bool:
        """Cancel a job. False if it is not known (yet).

        A job is only registered once its images are received and converted: a cancel
        that arrives before is remembered, and applied when the job comes.
        """
        job = self.jobs.get(job_id)
        if job is not None:
            job.cancel("cancelled by the user")
            return True
        if job_id not in self._finished:
            self._early_cancels[job_id] = time.time()
            while len(self._early_cancels) > MAX_EARLY_CANCELS:
                self._early_cancels.pop(next(iter(self._early_cancels)))
        return False

    def shutdown(self) -> None:
        for job in list(self.jobs.values()):
            job.cancel("server shutting down")

    async def run(
        self,
        kind: str,
        payload: Dict[str, Any],
        on_log: OnLog,
        job_id: Optional[str] = None,
        is_disconnected: Optional[Callable[[], Awaitable[bool]]] = None,
    ) -> Result:
        job_id = job_id or uuid.uuid4().hex
        if job_id in self.jobs:
            return 409, {"detail": f"Job {job_id} is already running.", "code": "job_exists"}
        if self._slots is None:
            self._slots = asyncio.Semaphore(self.max_jobs)
        job = Job(job_id, kind)
        cancelled_at = self._early_cancels.pop(job_id, None)
        if cancelled_at is not None and time.time() - cancelled_at < EARLY_CANCEL_TTL_S:
            job.cancel("cancelled by the user")
            return self._cancelled(job)
        self.jobs[job_id] = job
        try:
            if self._slots.locked():
                on_log(time.time(), f"⏳ Waiting for a free worker ({self.max_jobs} computation(s) already running)...")
            if not await self._acquire_slot(job, is_disconnected):
                return self._cancelled(job)
            try:
                return await self._run_process(job, payload, on_log, is_disconnected)
            finally:
                self._slots.release()
        finally:
            self.jobs.pop(job_id, None)
            self._finished.append(job_id)

    async def _acquire_slot(self, job, is_disconnected) -> bool:
        """Wait for a free worker. False if the job is cancelled meanwhile."""
        slot = asyncio.ensure_future(self._slots.acquire())
        acquired = False
        try:
            while not slot.done() and not job.cancel_reason:
                await asyncio.wait({slot}, timeout=0.5)
                if not slot.done() and is_disconnected is not None and await is_disconnected():
                    job.cancel("client disconnected")
            acquired = not job.cancel_reason
            return acquired
        finally:
            if not acquired and not slot.cancel():  # already granted: give it back
                self._slots.release()

    async def _run_process(self, job, payload, on_log, is_disconnected) -> Result:
        ctx = self._context()
        reader, writer = ctx.Pipe(duplex=False)
        process = ctx.Process(
            target=_worker_main, args=(job.kind, payload, writer), name=f"pd-{job.kind}-{job.id[:8]}", daemon=True
        )
        loop = asyncio.get_running_loop()
        future = loop.create_future()
        process.start()
        # The worker holds the only write end: if it dies, even in the middle of a message,
        # the pump thread gets an end of file instead of waiting forever
        writer.close()
        job.process, job.started = process, time.time()
        logger.info(f"▶️  Job {job.id} ({job.kind}) started in process {process.pid}")
        threading.Thread(target=_pump, args=(reader, loop, future, on_log), daemon=True).start()
        try:
            while not future.done():
                await asyncio.wait({future}, timeout=0.5)
                if not future.done() and is_disconnected is not None and await is_disconnected():
                    job.cancel("client disconnected")
            result = future.result()
        finally:
            process.join(timeout=2)
            if process.is_alive():
                process.kill()
                process.join(timeout=2)
        logger.info(
            f"⏹️  Job {job.id} ({job.kind}) finished in {time.time() - job.started:.2f}s "
            f"(exit code {process.exitcode})"
        )
        if job.cancel_reason:
            return self._cancelled(job)
        if result is None:
            signal_text = f"signal {-process.exitcode}" if (process.exitcode or 0) < 0 else f"exit code {process.exitcode}"
            return 500, {
                "detail": f"The computation process died ({signal_text}), possibly out of memory.",
                "code": "worker_died",
            }
        return result

    @staticmethod
    def _cancelled(job: Job) -> Result:
        return 409, {"detail": f"Computation cancelled ({job.cancel_reason}).", "code": "cancelled"}


jobs = JobManager()
