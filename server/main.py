"""FastAPI sidecar: a thin HTTP wrapper around fire_engine.

Run dev:  python server/main.py            (or: uvicorn server.main:app --port 8765)
The Tauri shell spawns this as a sidecar and injects the port via FIRE_PORT.
"""

from __future__ import annotations

import asyncio
import json
import multiprocessing
import os
import re
import threading
from contextlib import asynccontextmanager
from datetime import date, datetime, timezone
from functools import wraps
from pathlib import Path
from typing import Any, Optional
from uuid import uuid4

from fastapi import FastAPI, HTTPException, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from pydantic import BaseModel, Field

from fire_engine import SCHEMA_VERSION, Scenario, example_scenario, run
from fire_engine import metrics as m
from fire_engine.sampling import historical_meta, sample_paths
from fire_engine.taxes import load_tax_tables

import analyses
import storage
from analysis_pool import AnalysisPool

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
        print(f"could not back up older plans: {error}")
    yield
    pool.close()


app = FastAPI(title="fire-engine", version="1.1.0", lifespan=_lifespan)
RESULT_CACHE_VERSION = 9  # bump when /simulate output math changes without a schema bump
# v5: NIIT added, IRMAA moved to two-year-lagged MAGI, RMD age by birth year
# v6: historical dataset extended to 1871-2025 (bootstrap draws change)
# v7: tax tables by plan year plus the 1.1 modeling corrections (see CHANGELOG.md)
app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://localhost:1420", "http://localhost:1430",
                   "http://localhost:5173",
                   "tauri://localhost", "http://tauri.localhost"],
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.exception_handler(ValueError)
def _value_error_handler(_request: Request, exc: ValueError) -> JSONResponse:
    """A scenario the engine rejects (see validate_invariants) is a client
    error, not a server fault — return 400 with the message, not an opaque 500."""
    return JSONResponse(status_code=400, content={"detail": str(exc)})


def _safe_name(name: str) -> str:
    cleaned = re.sub(r"[^A-Za-z0-9 _-]", "", name).strip()
    if not cleaned:
        raise HTTPException(400, "invalid scenario name")
    return cleaned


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
    return await pool.run(request, analyses.sweep, req)


@app.post("/simulate/freedom")
async def freedom(req: analyses.FreedomRequest, request: Request) -> dict:
    return await pool.run(request, analyses.freedom, req)


@app.post("/simulate/max-spend")
async def max_spend(req: analyses.MaxSpendRequest, request: Request) -> dict:
    return await pool.run(request, analyses.max_spend, req)


@app.post("/simulate/surface")
async def surface(req: analyses.SurfaceRequest, request: Request) -> dict:
    return await pool.run(request, analyses.surface, req)


@app.post("/simulate/sensitivity")
async def sensitivity(req: analyses.SensitivityRequest, request: Request) -> dict:
    return await pool.run(request, analyses.sensitivity, req)


@app.post("/simulate/standing")
async def standing(req: analyses.StandingRequest, request: Request) -> dict:
    return await pool.run(request, analyses.standing, req)


@app.post("/simulate/levers")
async def levers(req: analyses.LeversRequest, request: Request) -> dict:
    parts = max(pool.size, 1)
    found = await asyncio.gather(*(
        pool.run(request, analyses.try_moves, req.model_copy(update={"part": i, "parts": parts}))
        for i in range(parts)))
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
    if not COMPARE_RUNS_FILE.exists():
        return []
    try:
        runs = json.loads(storage.read_text(COMPARE_RUNS_FILE))
    except (json.JSONDecodeError, OSError):
        return []
    return runs if isinstance(runs, list) else []


def _save_compare_runs(runs: list[dict]) -> None:
    APP_DATA.mkdir(parents=True, exist_ok=True)
    storage.write_text(COMPARE_RUNS_FILE, json.dumps(runs, indent=2))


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
    for i, run in enumerate(runs):
        if run.get("id") != run_id:
            continue
        patch = req.model_dump(exclude_unset=True)
        if "scenario" in patch and req.scenario is not None:
            patch["scenario"] = json.loads(req.scenario.model_dump_json())
            patch["scenario_schema_version"] = SCHEMA_VERSION
            patch["sim_n_paths"] = req.scenario.sim.n_paths
            patch["seed"] = req.scenario.sim.seed
        if "result" in patch:
            patch["result_cache_version"] = RESULT_CACHE_VERSION
        run.update(patch)
        run["updated_at"] = _now_iso()
        runs[i] = run
        _save_compare_runs(runs)
        return run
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
    raw = json.loads(storage.read_text(WORKSPACE_FILE))
    if raw.get("schema_version", 0) > SCHEMA_VERSION:
        raise HTTPException(409, "workspace was saved by a newer app version")
    return Scenario.model_validate(raw)


@app.put("/workspace")
def save_workspace(scenario: Scenario) -> dict:
    APP_DATA.mkdir(parents=True, exist_ok=True)
    scenario.schema_version = SCHEMA_VERSION
    storage.write_text(WORKSPACE_FILE, scenario.model_dump_json(indent=2))
    return {"saved": True}


# ---------------------------------------------------------------- scenarios

@app.get("/scenarios")
def list_scenarios() -> list[dict]:
    SCENARIO_DIR.mkdir(parents=True, exist_ok=True)
    out = []
    for f in sorted(SCENARIO_DIR.glob("*.json")):
        try:
            raw = json.loads(storage.read_text(f))
            out.append({"name": raw.get("name", f.stem),
                        "schema_version": raw.get("schema_version")})
        except (json.JSONDecodeError, OSError):
            continue
    return out


@app.get("/scenarios/{name}")
def get_scenario(name: str) -> Scenario:
    path = SCENARIO_DIR / f"{_safe_name(name)}.json"
    if not path.exists():
        raise HTTPException(404, f"scenario {name!r} not found")
    raw = json.loads(storage.read_text(path))
    if raw.get("schema_version", 0) > SCHEMA_VERSION:
        raise HTTPException(409, "scenario was saved by a newer app version")
    return Scenario.model_validate(raw)


@app.put("/scenarios/{name}")
def save_scenario(name: str, scenario: Scenario) -> dict:
    SCENARIO_DIR.mkdir(parents=True, exist_ok=True)
    scenario.name = _safe_name(name)
    scenario.schema_version = SCHEMA_VERSION
    path = SCENARIO_DIR / f"{scenario.name}.json"
    storage.write_text(path, scenario.model_dump_json(indent=2))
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
    if CATEGORY_FILE.exists():
        return [Category.model_validate(c) for c in json.loads(storage.read_text(CATEGORY_FILE))]
    return [Category.model_validate(c) for c in DEFAULT_CATEGORIES]


@app.put("/categories")
def save_categories(categories: list[Category]) -> dict:
    slugs = [c.slug for c in categories]
    if len(set(slugs)) != len(slugs):
        raise HTTPException(400, "duplicate category slugs")
    APP_DATA.mkdir(parents=True, exist_ok=True)
    storage.write_text(CATEGORY_FILE, json.dumps([c.model_dump() for c in categories], indent=2))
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
    if SNAPSHOT_FILE.exists():
        return json.loads(storage.read_text(SNAPSHOT_FILE))
    return []


@app.get("/snapshots")
def get_snapshots() -> list[dict]:
    return _load_snapshots()


@app.post("/snapshots")
@_one_at_a_time
def add_snapshot(snap: Snapshot) -> dict:
    APP_DATA.mkdir(parents=True, exist_ok=True)
    snaps = [s for s in _load_snapshots() if s["date"] != snap.date.isoformat()]
    snaps.append(json.loads(snap.model_dump_json()))
    snaps.sort(key=lambda s: s["date"])
    storage.write_text(SNAPSHOT_FILE, json.dumps(snaps, indent=2))
    return {"count": len(snaps)}


@app.delete("/snapshots/{snap_date}")
@_one_at_a_time
def delete_snapshot(snap_date: str) -> dict:
    snaps = [s for s in _load_snapshots() if s["date"] != snap_date]
    storage.write_text(SNAPSHOT_FILE, json.dumps(snaps, indent=2))
    return {"count": len(snaps)}


if __name__ == "__main__":
    multiprocessing.freeze_support()  # lets the packaged .exe start analysis workers
    import uvicorn

    port = int(os.environ.get("FIRE_PORT", "8765"))
    uvicorn.run(app, host="127.0.0.1", port=port)
