"""Run slow analyses in worker processes.

An analysis is dozens of simulations. In the server's own process they would compete
with each other and with the main projection for one Python interpreter lock, so
moving a slider could freeze the app for a minute. Each worker is a separate process
that handles one analysis at a time. If the page cancels its request, usually because
an input changed, the worker stops at its next simulation and takes the next job.

Set FIRE_WORKERS=0 to run everything in the server process instead.
"""

from __future__ import annotations

import asyncio
import multiprocessing
import os
import threading
from multiprocessing.connection import Connection
from typing import Any, Callable

from fastapi import HTTPException, Request
from fastapi.concurrency import run_in_threadpool

MAX_WORKERS = 6
POLL_SECONDS = 0.02
DISCONNECT_CHECK_SECONDS = 0.2
CLIENT_CLOSED_REQUEST = 499
OUT_OF_RANGE = "One of the plan's numbers is too extreme to calculate with."


class _Cancelled(Exception):
    """The request this analysis was for has gone away."""


def _worker_main(pipe: Connection) -> None:
    from fire_engine import engine

    # Never outlive the server, however it stops.
    parent = multiprocessing.parent_process()
    if parent is not None:
        threading.Thread(target=lambda: (parent.join(), os._exit(0)), daemon=True).start()

    def stop_if_cancelled() -> None:
        # While a job runs, the only message the server sends is a cancellation.
        if pipe.poll():
            pipe.recv()
            raise _Cancelled

    engine.before_run = stop_if_cancelled
    while True:
        try:
            message = pipe.recv()
        except (EOFError, OSError):
            return
        if message is None:  # a cancellation that arrived after its job finished
            continue
        analysis, request = message
        try:
            reply = ("done", analysis(request))
        except _Cancelled:
            reply = ("cancelled", None)
        except ValueError as exc:
            reply = ("invalid", str(exc))
        except ArithmeticError as exc:
            reply = ("invalid", f"{OUT_OF_RANGE} ({exc})")
        except Exception as exc:  # report it; the worker is still usable
            reply = ("failed", f"{type(exc).__name__}: {exc}")
        pipe.send(reply)


class _Worker:
    def __init__(self) -> None:
        context = multiprocessing.get_context("spawn")
        self.pipe, theirs = context.Pipe()
        self.process = context.Process(target=_worker_main, args=(theirs,), daemon=True)
        self.process.start()
        theirs.close()

    def stop(self) -> None:
        self.process.terminate()
        self.pipe.close()


class AnalysisPool:
    def __init__(self, size: int | None = None) -> None:
        if size is None:
            configured = os.environ.get("FIRE_WORKERS")
            # leave one core for the server and the window
            size = int(configured) if configured else min(MAX_WORKERS, (os.cpu_count() or 2) - 1)
        self.in_process = size <= 0
        self.size = max(size, 1)
        self._idle: list[_Worker] = []
        self._slots: asyncio.Semaphore | None = None

    async def run(self, http: Request, analysis: Callable[[Any], dict], request: Any) -> dict:
        if self.in_process:
            return await run_in_threadpool(analysis, request)
        if self._slots is None:
            self._slots = asyncio.Semaphore(self.size)
        async with self._slots:
            if await http.is_disconnected():
                raise HTTPException(CLIENT_CLOSED_REQUEST, "request cancelled")
            worker = self._take_idle() or await run_in_threadpool(_Worker)
            try:
                status, value = await self._ask(worker, http, (analysis, request))
            except (EOFError, OSError) as error:
                worker.stop()
                raise RuntimeError("a worker process stopped during an analysis") from error
            except BaseException:  # abandoned midway: do not reuse it
                worker.stop()
                raise
            self._idle.append(worker)
        if status == "done":
            return value
        if status == "invalid":
            raise ValueError(value)
        if status == "cancelled":
            raise HTTPException(CLIENT_CLOSED_REQUEST, "request cancelled")
        raise RuntimeError(value)

    async def run_all(self, http: Request, analysis: Callable[[Any], Any],
                      requests: list[Any]) -> list[Any]:
        """One analysis shared between workers: the answers, in the order of `requests`."""
        return await asyncio.gather(*(self.run(http, analysis, r) for r in requests))

    def _take_idle(self) -> _Worker | None:
        """A worker that is waiting for a job, passing over any that died meanwhile."""
        while self._idle:
            worker = self._idle.pop()
            if worker.process.is_alive():
                return worker
            worker.stop()
        return None

    @staticmethod
    async def _ask(worker: _Worker, http: Request, job: tuple) -> tuple[str, Any]:
        worker.pipe.send(job)
        cancelled = False
        waited = 0.0
        while not worker.pipe.poll():
            await asyncio.sleep(POLL_SECONDS)
            waited += POLL_SECONDS
            if waited >= DISCONNECT_CHECK_SECONDS and not cancelled:
                waited = 0.0
                if await http.is_disconnected():
                    worker.pipe.send(None)
                    cancelled = True
        return worker.pipe.recv()

    def close(self) -> None:
        for worker in self._idle:
            worker.stop()
        self._idle.clear()
