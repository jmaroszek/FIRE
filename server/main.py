"""FastAPI sidecar: a thin HTTP wrapper around fire_engine.

Run dev:  python server/main.py            (or: uvicorn server.main:app --port 8765)
The Tauri shell spawns this as a sidecar on a free port, passed in FIRE_PORT, and sets
FIRE_EXIT_WITH_PARENT so the engine never outlives the window (see src-tauri/src/lib.rs).
"""

from __future__ import annotations

import errno
import json
import logging
import logging.handlers
import multiprocessing
import os
import re
import sys
import threading
from contextlib import asynccontextmanager
from datetime import date, datetime, timezone
from functools import wraps
from pathlib import Path
from typing import Any, Callable, Optional
from uuid import uuid4

from fastapi import FastAPI, HTTPException, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from starlette.datastructures import Headers
from starlette.middleware.trustedhost import TrustedHostMiddleware
from pydantic import BaseModel, Field

from fire_engine import SCHEMA_VERSION, Scenario, example_scenario, run
from fire_engine import metrics as m
from fire_engine.sampling import historical_meta
from fire_engine.taxes import load_tax_tables

import analyses
import storage
from analysis_pool import OUT_OF_RANGE, AnalysisPool

APP_DATA = Path(os.environ.get("FIRE_DATA_DIR",
                               Path(os.environ.get("APPDATA", Path.home())) / "fire-app"))
SCENARIO_DIR = APP_DATA / "scenarios"
SNAPSHOT_FILE = APP_DATA / "snapshots.json"
WORKSPACE_FILE = APP_DATA / "workspace.json"
CATEGORY_FILE = APP_DATA / "categories.json"
COMPARE_RUNS_FILE = APP_DATA / "compare_runs.json"

# Spending categories are add-only by policy: slugs are permanent identifiers
# referenced by snapshots forever; display names and order are free to change.
DEFAULT_CATEGORIES = [
    {"slug": "home", "name": "Home", "essential": True},
    {"slug": "utilities", "name": "Utilities", "essential": True},
    {"slug": "food", "name": "Food", "essential": True},
    {"slug": "auto", "name": "Auto", "essential": True},
    {"slug": "insurance", "name": "Insurance", "essential": True},
    {"slug": "health", "name": "Health", "essential": True},
    {"slug": "technology", "name": "Technology", "essential": False},
    {"slug": "entertainment", "name": "Entertainment", "essential": False},
    {"slug": "travel", "name": "Travel", "essential": False},
    {"slug": "self-care", "name": "Self Care", "essential": False},
    {"slug": "fashion", "name": "Fashion", "essential": False},
    {"slug": "gifts", "name": "Gifts", "essential": False},
    {"slug": "other", "name": "Other", "essential": False},
]

pool = AnalysisPool()


@asynccontextmanager
async def _lifespan(_app: FastAPI):
    try:
        storage.back_up_older_plans(APP_DATA, SCHEMA_VERSION)
    except OSError as error:  # a failed copy must not keep the app from starting
        logging.warning("could not back up older plans: %s", error)
    yield
    pool.close()


app = FastAPI(title="fire-engine", version="1.1.0", lifespan=_lifespan)
RESULT_CACHE_VERSION = 10  # bump when /simulate output math changes without a schema bump
# v5: NIIT added, IRMAA moved to two-year-lagged MAGI, RMD age by birth year
# v6: historical dataset extended to 1871-2025 (bootstrap draws change)
# v7: tax tables by plan year plus the 1.1 modeling corrections (see CHANGELOG.md)

# Any page open in the user's browser can send requests to this port, so only the app's
# own window may use it, plus the development servers when running from source.
ALLOWED_ORIGINS = ["tauri://localhost", "http://tauri.localhost"]
if not getattr(sys, "frozen", False):
    ALLOWED_ORIGINS += ["http://localhost:1420", "http://localhost:1430", "http://localhost:5173"]


class RefuseOtherSites:
    """Turn away requests that a browser says come from another site. CORS alone only
    keeps the other site from reading the answer; the request itself would still run."""

    def __init__(self, app) -> None:
        self.app = app

    async def __call__(self, scope, receive, send) -> None:
        origin = Headers(scope=scope).get("origin") if scope["type"] == "http" else None
        if origin is not None and origin not in ALLOWED_ORIGINS:
            await JSONResponse({"detail": "not allowed from this site"}, 403)(scope, receive, send)
            return
        await self.app(scope, receive, send)


class AnswerCrashes:
    """Turn an unexpected error into an answer. Starlette's own handler sits outside the
    CORS headers, without which the page cannot tell an error from an engine that is gone."""

    def __init__(self, app) -> None:
        self.app = app

    async def __call__(self, scope, receive, send) -> None:
        started = False

        async def watched_send(message) -> None:
            nonlocal started
            started = True
            await send(message)

        try:
            await self.app(scope, receive, watched_send)
        except Exception:
            if scope["type"] != "http" or started:
                raise
            logging.exception("%s %s failed", scope["method"], scope["path"])
            await JSONResponse({"detail": f"The engine had an internal error. The details are in "
                                          f"{APP_DATA / 'engine.log'}."}, 500)(scope, receive, send)


app.add_middleware(AnswerCrashes)  # the first one added is the innermost
app.add_middleware(CORSMiddleware, allow_origins=ALLOWED_ORIGINS,
                   allow_methods=["*"], allow_headers=["*"])
app.add_middleware(RefuseOtherSites)
# A site can point its own domain name at 127.0.0.1 to pass for this server ("DNS
# rebinding"). Its requests still carry that name, so accept only the local ones.
app.add_middleware(TrustedHostMiddleware, allowed_hosts=["127.0.0.1", "localhost"])


@app.exception_handler(ValueError)
def _value_error_handler(_request: Request, exc: ValueError) -> JSONResponse:
    """A scenario the engine rejects (see validate_invariants) is a client
    error, not a server fault — return 400 with the message, not an opaque 500."""
    return JSONResponse(status_code=400, content={"detail": str(exc)})


@app.exception_handler(ArithmeticError)
def _arithmetic_error_handler(_request: Request, exc: ArithmeticError) -> JSONResponse:
    """An input so extreme that the math overflows or divides by zero."""
    return JSONResponse(status_code=400, content={"detail": f"{OUT_OF_RANGE} ({exc})"})


@app.exception_handler(OSError)
def _os_error_handler(_request: Request, exc: OSError) -> JSONResponse:
    """The computer refused to read or write a file, which the user may be able to fix."""
    logging.error("file error: %s", exc)
    why = {errno.ENOSPC: "The disk is full.",
           errno.EDQUOT: "The disk is full.",
           errno.EACCES: "This computer does not allow it.",
           errno.EPERM: "This computer does not allow it."}.get(exc.errno, f"{exc.strerror or exc}.")
    return JSONResponse(status_code=507, content={
        "detail": f"FIRE could not use its data folder, {APP_DATA}. {why}"})


# Windows keeps these for devices, with any extension.
_RESERVED_NAMES = {"CON", "PRN", "AUX", "NUL",
                   *(f"{port}{n}" for port in ("COM", "LPT") for n in range(1, 10))}
MAX_NAME_LENGTH = 100


def _safe_name(name: str) -> str:
    cleaned = re.sub(r"[^A-Za-z0-9 _-]", "", name).strip()
    if not cleaned:
        raise HTTPException(400, "A plan name needs at least one letter or number.")
    if cleaned.upper() in _RESERVED_NAMES:
        raise HTTPException(400, f'Windows does not allow a file called "{cleaned}". '
                                 "Choose another plan name.")
    if len(cleaned) > MAX_NAME_LENGTH:
        raise HTTPException(400, f"A plan name can have at most {MAX_NAME_LENGTH} characters.")
    return cleaned


# ---------------------------------------------------------------- data files
# Reading never changes a file. A file that cannot be opened is reported to the page,
# and moved aside, not overwritten, when something is next saved in its place.

_file_problems: dict[str, str] = {}


def _report_unreadable(path: Path, what: str) -> None:
    _file_problems[path.name] = (
        f"{what} could not be opened. The file may be damaged or from a newer version of "
        f"FIRE. It is kept in {path.parent} as {path.name}, and saving will not erase it.")


@app.get("/file-problems")
def file_problems() -> list[str]:
    """What could not be opened since the engine started, in words for the user."""
    return list(_file_problems.values())


def _check_plan(raw: Any) -> Scenario:
    if not isinstance(raw, dict):
        raise ValueError("not a plan")
    if (raw.get("schema_version") or 0) > SCHEMA_VERSION:
        raise ValueError("saved by a newer version of FIRE")
    return Scenario.model_validate(raw)


def _read_plan(path: Path, what: str) -> Scenario:
    try:
        return storage.read_json(path, _check_plan)
    except storage.UnreadableFile as error:
        _report_unreadable(path, what)
        raise HTTPException(409, f"{what} could not be opened ({error})") from error


def _write_plan(path: Path, plan: Scenario) -> None:
    storage.keep_unreadable(path, _check_plan)
    storage.write_text(path, plan.model_dump_json(indent=2))


def _records_of(kind: type[BaseModel]) -> Callable[[Any], list[dict]]:
    """A check for a file of records. It keeps fields this version does not know."""
    def check(raw: Any) -> list[dict]:
        if not (isinstance(raw, list) and all(isinstance(item, dict) for item in raw)):
            raise ValueError("not a list of records")
        for item in raw:
            kind.model_validate(item)
        return raw
    return check


def _read_records(path: Path, what: str, kind: type[BaseModel]) -> list[dict] | None:
    """The records in a data file, or None when there is none to use."""
    if not path.exists():
        return None
    try:
        return storage.read_json(path, _records_of(kind))
    except storage.UnreadableFile:
        _report_unreadable(path, what)
        return None


def _write_records(path: Path, records: list[dict], kind: type[BaseModel]) -> None:
    storage.keep_unreadable(path, _records_of(kind))
    storage.write_text(path, json.dumps(records))


# Data provenance, computed once: the bundled history's version + year range and
# the tax tables' base year, shown in the UI where the user forms trust in the
# model. dataset_version also folds into the frontend result-cache key, so a data
# refresh invalidates results computed on the old dataset.
_HIST_META = historical_meta()
_TAX_BASE_YEAR = load_tax_tables().base_year


@app.get("/health")
def health() -> dict:
    return {
        "ok": True,
        "schema_version": SCHEMA_VERSION,
        "result_cache_version": RESULT_CACHE_VERSION,
        "dataset_version": _HIST_META["dataset_version"],
        "dataset_start_year": _HIST_META["start_year"],
        "dataset_end_year": _HIST_META["end_year"],
        "tax_base_year": _TAX_BASE_YEAR,
    }


@app.get("/defaults")
def defaults() -> Scenario:
    """The demo plan, starting this year with the demo person at the same age."""
    demo = example_scenario()
    years = max(date.today().year - demo.sim.start_year, 0)
    demo.sim.start_year += years
    demo.profile.birth_year += years
    return demo


@app.get("/blank")
def blank() -> Scenario:
    """A plan with nothing filled in, for the guided setup."""
    plan = Scenario()
    plan.sim.start_year = max(date.today().year, plan.sim.start_year)
    return plan


@app.post("/simulate")
def simulate(scenario: Scenario) -> dict:
    result = run(scenario)
    summary = m.summarize(result)
    summary["scenario_name"] = scenario.name
    summary["history"] = m.history_test(scenario)
    return summary


# ---------------------------------------------------------------- analyses
# These each take many simulations. They run in worker processes so /simulate stays
# quick, and stop when the page that asked has moved on (see analysis_pool.py).

@app.post("/simulate/horizons")
async def horizons(req: analyses.HorizonsRequest, request: Request) -> dict:
    return await pool.run(request, analyses.horizons, req)


@app.post("/simulate/sweep")
async def sweep(req: analyses.SweepRequest, request: Request) -> dict:
    ages = m.sweep_ages(req.scenario) if req.ages is None else req.ages
    found = await pool.run_all(request, analyses.sweep_part, [
        req.model_copy(update={"ages": share}) for share in analyses.share_ages(ages, pool.size)])
    return analyses.merge_sweep(req, found)


@app.post("/simulate/freedom")
async def freedom(req: analyses.FreedomRequest, request: Request) -> dict:
    return await pool.run(request, analyses.freedom, req)


@app.post("/simulate/max-spend")
async def max_spend(req: analyses.MaxSpendRequest, request: Request) -> dict:
    return await pool.run(request, analyses.max_spend, req)


@app.post("/simulate/surface")
async def surface(req: analyses.SurfaceRequest, request: Request) -> dict:
    ages = m.surface_ages(req.scenario) if req.ages is None else req.ages
    found = await pool.run_all(request, analyses.surface_part, [
        req.model_copy(update={"ages": share}) for share in analyses.share_ages(ages, pool.size)])
    return analyses.merge_surface(ages, found)


@app.post("/simulate/sensitivity")
async def sensitivity(req: analyses.SensitivityRequest, request: Request) -> dict:
    return await pool.run(request, analyses.sensitivity, req)


@app.post("/simulate/standing")
async def standing(req: analyses.StandingRequest, request: Request) -> dict:
    return await pool.run(request, analyses.standing, req)


@app.post("/simulate/levers")
async def levers(req: analyses.LeversRequest, request: Request) -> dict:
    found = await pool.run_all(request, analyses.try_moves, [
        req.model_copy(update={"part": i, "parts": pool.size}) for i in range(pool.size)])
    return m.ranked(req.base.model_dump(), [move for moves in found for move in moves])


@app.post("/simulate/stress")
async def stress(req: analyses.StressRequest, request: Request) -> dict:
    return await pool.run(request, analyses.stress, req)


@app.post("/simulate/stress-earliest")
async def stress_earliest(req: analyses.StressEarliestRequest, request: Request) -> dict:
    return await pool.run(request, analyses.stress_earliest, req)


@app.post("/simulate/tax-regime")
async def tax_regime(req: analyses.TaxRegimeRequest, request: Request) -> dict:
    return await pool.run(request, analyses.tax_regime, req)


@app.post("/simulate/bridge-crash")
async def bridge_crash(req: analyses.BridgeCrashRequest, request: Request) -> dict:
    return await pool.run(request, analyses.bridge_crash, req)


@app.post("/simulate/ladder-savings")
async def ladder_savings(req: analyses.LadderSavingsRequest, request: Request) -> dict:
    return await pool.run(request, analyses.ladder_savings, req)


@app.post("/simulate/choice")
async def choice(req: analyses.ChoiceRequest, request: Request) -> dict:
    return await pool.run(request, analyses.choice, req)


@app.post("/simulate/protection")
async def protection(req: analyses.ProtectionRequest, request: Request) -> dict:
    return await pool.run(request, analyses.protection, req)


# ---------------------------------------------------------------- compare runs
# A saved compare run is a durable, user-curated simulation artifact: inputs,
# outputs, notes, and version metadata. It is intentionally separate from the
# Scenario schema, which stays as pure editable inputs.

class CompareRunCreate(BaseModel):
    name: str
    description: str = ""
    color: str = ""
    active: bool = False
    scenario: Scenario
    result: dict[str, Any]
    sweep: Optional[dict[str, Any]] = None
    mcNumber: Optional[float] = None
    source_scenario_name: str = ""


class CompareRunPatch(BaseModel):
    name: Optional[str] = None
    description: Optional[str] = None
    color: Optional[str] = None
    active: Optional[bool] = None
    scenario: Optional[Scenario] = None
    result: Optional[dict[str, Any]] = None
    sweep: Optional[dict[str, Any]] = None
    mcNumber: Optional[float] = None
    source_scenario_name: Optional[str] = None


class SavedRun(BaseModel):
    """The parts of a saved run that Compare cannot do without."""
    id: str
    name: str
    scenario: dict[str, Any]
    result: dict[str, Any]


def _now_iso() -> str:
    return datetime.now(timezone.utc).isoformat()


_library_lock = threading.Lock()


def _one_at_a_time(change):
    """Requests run in parallel threads, and each change rewrites the whole file: without
    this, two changes at once would keep only the later one."""
    @wraps(change)
    def locked(*args, **kwargs):
        with _library_lock:
            return change(*args, **kwargs)
    return locked


def _load_compare_runs() -> list[dict]:
    return _read_records(COMPARE_RUNS_FILE, "Your saved runs", SavedRun) or []


def _save_compare_runs(runs: list[dict]) -> None:
    _write_records(COMPARE_RUNS_FILE, runs, SavedRun)


@app.get("/compare-runs")
def list_compare_runs() -> list[dict]:
    return _load_compare_runs()


@app.post("/compare-runs")
@_one_at_a_time
def create_compare_run(req: CompareRunCreate) -> dict:
    runs = _load_compare_runs()
    now = _now_iso()
    scenario_json = json.loads(req.scenario.model_dump_json())
    run = {
        "id": f"run-{uuid4().hex}",
        "name": req.name.strip() or req.scenario.name,
        "description": req.description,
        "color": req.color,
        "active": False,
        "created_at": now,
        "updated_at": now,
        "scenario": scenario_json,
        "result": req.result,
        "sweep": req.sweep,
        "mcNumber": req.mcNumber,
        "scenario_schema_version": SCHEMA_VERSION,
        "result_cache_version": RESULT_CACHE_VERSION,
        "sim_n_paths": req.scenario.sim.n_paths,
        "seed": req.scenario.sim.seed,
        "source_scenario_name": req.source_scenario_name or req.scenario.name,
    }
    runs.append(run)
    _save_compare_runs(runs)
    return run


@app.patch("/compare-runs/{run_id}")
@_one_at_a_time
def patch_compare_run(run_id: str, req: CompareRunPatch) -> dict:
    runs = _load_compare_runs()
    for saved in runs:
        if saved.get("id") != run_id:
            continue
        patch = req.model_dump(exclude_unset=True)
        if "scenario" in patch and req.scenario is not None:
            patch["scenario"] = json.loads(req.scenario.model_dump_json())
            patch["scenario_schema_version"] = SCHEMA_VERSION
            patch["sim_n_paths"] = req.scenario.sim.n_paths
            patch["seed"] = req.scenario.sim.seed
        if "result" in patch:
            patch["result_cache_version"] = RESULT_CACHE_VERSION
        saved.update(patch)
        saved["updated_at"] = _now_iso()
        _save_compare_runs(runs)
        return saved
    raise HTTPException(404, f"compare run {run_id!r} not found")


@app.delete("/compare-runs/{run_id}")
@_one_at_a_time
def delete_compare_run(run_id: str) -> dict:
    runs = _load_compare_runs()
    kept = [r for r in runs if r.get("id") != run_id]
    if len(kept) == len(runs):
        raise HTTPException(404, f"compare run {run_id!r} not found")
    _save_compare_runs(kept)
    return {"deleted": run_id}


# ---------------------------------------------------------------- workspace
# The working scenario, autosaved on every edit so the app reopens exactly
# where you left off — independent of named "saved scenarios".

@app.get("/workspace")
def get_workspace() -> Scenario:
    if not WORKSPACE_FILE.exists():
        raise HTTPException(404, "no workspace yet")
    return _read_plan(WORKSPACE_FILE, "Your Workspace plan")


@app.put("/workspace")
def save_workspace(scenario: Scenario) -> dict:
    scenario.schema_version = SCHEMA_VERSION
    _write_plan(WORKSPACE_FILE, scenario)
    return {"saved": True}


# ---------------------------------------------------------------- scenarios

@app.get("/scenarios")
def list_scenarios() -> list[dict]:
    out = []
    for f in sorted(SCENARIO_DIR.glob("*.json")):
        try:
            raw = json.loads(storage.read_text(f))
            out.append({"name": raw.get("name") or f.stem,
                        "schema_version": raw.get("schema_version")})
        except (ValueError, OSError, AttributeError, RecursionError):
            _report_unreadable(f, f'The plan "{f.stem}"')
    return out


@app.get("/scenarios/{name}")
def get_scenario(name: str) -> Scenario:
    path = SCENARIO_DIR / f"{_safe_name(name)}.json"
    if not path.exists():
        raise HTTPException(404, f"scenario {name!r} not found")
    return _read_plan(path, f'The plan "{name}"')


@app.put("/scenarios/{name}")
def save_scenario(name: str, scenario: Scenario) -> dict:
    scenario.name = _safe_name(name)
    scenario.schema_version = SCHEMA_VERSION
    _write_plan(SCENARIO_DIR / f"{scenario.name}.json", scenario)
    return {"saved": scenario.name}


@app.delete("/scenarios/{name}")
def delete_scenario(name: str) -> dict:
    path = SCENARIO_DIR / f"{_safe_name(name)}.json"
    if not path.exists():
        raise HTTPException(404, f"scenario {name!r} not found")
    path.unlink()
    return {"deleted": name}


# ---------------------------------------------------------------- categories

class Category(BaseModel):
    slug: str  # permanent identifier; never rename or reuse
    name: str  # display name, freely editable
    essential: bool = False


@app.get("/categories")
def get_categories() -> list[Category]:
    saved = _read_records(CATEGORY_FILE, "Your spending categories", Category)
    return [Category.model_validate(c) for c in (DEFAULT_CATEGORIES if saved is None else saved)]


@app.put("/categories")
def save_categories(categories: list[Category]) -> dict:
    slugs = [c.slug for c in categories]
    if len(set(slugs)) != len(slugs):
        raise HTTPException(400, "duplicate category slugs")
    _write_records(CATEGORY_FILE, [c.model_dump() for c in categories], Category)
    return {"saved": len(categories)}


# ---------------------------------------------------------------- snapshots

class Snapshot(BaseModel):
    date: date
    balances: dict[str, float] = Field(default_factory=dict)  # pool -> amount
    # annual spending by category slug, nominal dollars at the snapshot date
    spending: dict[str, float] = Field(default_factory=dict)
    # outstanding loan balances by liability name
    liabilities: dict[str, float] = Field(default_factory=dict)
    # Social-Security-covered earnings that year, nominal $ at the snapshot date
    earnings: float = 0.0
    note: str = ""


def _load_snapshots() -> list[dict]:
    return _read_records(SNAPSHOT_FILE, "Your balance snapshots", Snapshot) or []


@app.get("/snapshots")
def get_snapshots() -> list[dict]:
    return _load_snapshots()


@app.post("/snapshots")
@_one_at_a_time
def add_snapshot(snap: Snapshot) -> dict:
    snaps = [s for s in _load_snapshots() if s["date"] != snap.date.isoformat()]
    snaps.append(json.loads(snap.model_dump_json()))
    snaps.sort(key=lambda s: s["date"])
    _write_records(SNAPSHOT_FILE, snaps, Snapshot)
    return {"count": len(snaps)}


@app.delete("/snapshots/{snap_date}")
@_one_at_a_time
def delete_snapshot(snap_date: str) -> dict:
    snaps = [s for s in _load_snapshots() if s["date"] != snap_date]
    _write_records(SNAPSHOT_FILE, snaps, Snapshot)
    return {"count": len(snaps)}


def exit_with_parent() -> None:
    """Stop when the app window's process ends, even if it crashed. The app holds the
    other end of our standard input, which closes with it."""
    # Windows gives the analysis workers our standard input too, and a program cannot start
    # on one that somebody is waiting to read. So keep this one private and leave them an
    # empty one.
    pipe = os.dup(0)
    empty = os.open(os.devnull, os.O_RDONLY)
    os.dup2(empty, 0)
    os.close(empty)

    def wait() -> None:
        while os.read(pipe, 1024):
            pass
        os._exit(0)
    threading.Thread(target=wait, daemon=True).start()


def log_to_file() -> None:
    """Keep warnings and errors in engine.log, next to the plans."""
    try:
        APP_DATA.mkdir(parents=True, exist_ok=True)
        log = logging.handlers.RotatingFileHandler(
            APP_DATA / "engine.log", maxBytes=500_000, backupCount=1, encoding="utf-8")
    except OSError:  # start anyway: saving will tell the user what is wrong with the folder
        return
    logging.basicConfig(level=logging.WARNING, handlers=[log],
                        format="%(asctime)s %(levelname)s %(name)s: %(message)s")


if __name__ == "__main__":
    multiprocessing.freeze_support()  # lets the packaged .exe start analysis workers
    import uvicorn

    port = int(os.environ.get("FIRE_PORT", "8765"))
    if os.environ.get("FIRE_EXIT_WITH_PARENT"):  # started by the app, so nobody sees a console
        exit_with_parent()
        log_to_file()
        uvicorn.run(app, host="127.0.0.1", port=port, log_config=None, access_log=False)
    else:
        uvicorn.run(app, host="127.0.0.1", port=port)
