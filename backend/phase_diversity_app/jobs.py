"""
Run core computations in worker processes, off the asyncio event loop.

- One child process per job (``forkserver`` start method where available: the
  core, numpy and matplotlib are preloaded once in the fork server, so a job
  starts in milliseconds; ``spawn`` elsewhere, e.g. Windows). A separate
  process gives per-job isolation of stdout and of the core's global state
  (pyplot figures, prompt hook), keeps the server responsive, and makes
  cancellation a simple ``terminate()``.
- The worker streams the core's stdout lines through a ``multiprocessing``
  queue; a pump thread hands them to the event loop as they arrive (real-time
  WebSocket logs), followed by the final ``(status, body)``.
- At most ``PD_MAX_JOBS`` (default 2) computations run at once; the others wait.
"""

import asyncio
import logging
import multiprocessing as mp
import os
import queue
import re
import threading
import time
import traceback
import uuid
from dataclasses import dataclass, field
from typing import Any, Awaitable, Callable, Dict, Optional, Tuple

logger = logging.getLogger(__name__)

JOB_ID_PATTERN = re.compile(r"^[A-Za-z0-9_-]{1,64}$")

OnLog = Callable[[float, str], None]
Result = Tuple[int, Dict[str, Any]]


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


def _worker_main(kind: str, payload: Dict[str, Any], out_q) -> None:
    """Entry point of a job process: run the computation, stream logs, send the result."""
    logging.basicConfig(
        level=os.environ.get("PD_LOG_LEVEL", "INFO"),
        format="%(asctime)s - worker %(process)d - %(levelname)s - %(message)s",
    )
    from . import compute  # matplotlib Agg + core, see core_loader

    def emit(line: str) -> None:
        out_q.put(("log", time.time(), line))

    try:
        runner = compute.run_preview if kind == "preview" else compute.run_search
        out_q.put(("done", 200, runner(payload, emit)))
    except compute.ComputeError as e:
        out_q.put(("done", e.status, e.body()))
    except MemoryError:
        out_q.put(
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
        out_q.put(("done", 500, {"detail": f"Computation failed: {type(e).__name__}: {e}"}))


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


def _pump(out_q, process, loop, future, on_log: OnLog) -> None:
    """Thread: forward queue items to the event loop until the job ends."""

    def finish(result) -> None:
        loop.call_soon_threadsafe(lambda: future.done() or future.set_result(result))

    while True:
        try:
            item = out_q.get(timeout=0.2)
        except queue.Empty:
            if process.is_alive():
                continue
            try:  # the process is gone: drain what it may have flushed last
                item = out_q.get(timeout=0.5)
            except queue.Empty:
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

    def _context(self):
        if self._ctx is None:
            self._ctx = _mp_context(self.max_jobs)
        return self._ctx

    def cancel(self, job_id: str) -> bool:
        job = self.jobs.get(job_id)
        if job is None:
            return False
        job.cancel("cancelled by the user")
        return True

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
        self.jobs[job_id] = job
        try:
            if self._slots.locked():
                on_log(time.time(), f"⏳ Waiting for a free worker ({self.max_jobs} computation(s) already running)...")
            async with self._slots:
                if job.cancel_reason:
                    return self._cancelled(job)
                return await self._run_process(job, payload, on_log, is_disconnected)
        finally:
            self.jobs.pop(job_id, None)

    async def _run_process(self, job, payload, on_log, is_disconnected) -> Result:
        ctx = self._context()
        out_q = ctx.Queue()
        process = ctx.Process(
            target=_worker_main, args=(job.kind, payload, out_q), name=f"pd-{job.kind}-{job.id[:8]}", daemon=True
        )
        loop = asyncio.get_running_loop()
        future = loop.create_future()
        process.start()
        job.process, job.started = process, time.time()
        logger.info(f"▶️  Job {job.id} ({job.kind}) started in process {process.pid}")
        threading.Thread(target=_pump, args=(out_q, process, loop, future, on_log), daemon=True).start()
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
            out_q.close()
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
