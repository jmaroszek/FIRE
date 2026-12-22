"""API tests against the FastAPI TestClient (uses a temp data dir)."""

import errno
import importlib
import json
import os
import socket
import subprocess
import sys
import time
from concurrent.futures import ThreadPoolExecutor
from copy import deepcopy
from pathlib import Path

import httpx
import pytest
from fastapi.testclient import TestClient

sys.path.insert(0, str(Path(__file__).parent))


@pytest.fixture()
def client(tmp_path, monkeypatch):
    monkeypatch.setenv("FIRE_DATA_DIR", str(tmp_path))
    monkeypatch.setenv("FIRE_WORKERS", "0")  # analyses run in-process, except where tested
    import main as server_main
    importlib.reload(server_main)
    return TestClient(server_main.app, base_url="http://127.0.0.1:8765")


def small_scenario(client) -> dict:
    s = client.get("/defaults").json()
    s["sim"]["n_paths"] = 200
    return s


def test_health(client):
    body = client.get("/health").json()
    assert body["ok"] and body["schema_version"] >= 1
    assert body["result_cache_version"] >= 1


def test_simulate_returns_fan_and_metrics(client):
    s = small_scenario(client)
    body = client.post("/simulate", json=s).json()
    assert 0.0 <= body["success_rate"] <= 1.0
    fan = body["fan"]
    n_points = len(fan["real"]["p50"])
    assert n_points == len(body["ages"]) + 1
    # percentile ordering
    assert all(a <= b for a, b in zip(fan["real"]["p25"], fan["real"]["p75"]))
    assert body["ladder_schedule"]  # example scenario has a ladder
    assert "roth_matured_conversions" in body["accessibility_real"]


def test_defaults_include_disabled_housing(client):
    s = client.get("/defaults").json()
    assert "housing" in s
    assert s["housing"]["enabled"] is False
    assert s["housing"]["home_price"] > 0


def test_simulate_surfaces_home_overlay_when_enabled(client):
    s = small_scenario(client)
    # housing off: the overlay fields are empty
    off = client.post("/simulate", json=s).json()
    assert off["home_value_real"] == []
    assert off["net_worth_incl_home"] == {}
    # housing on: the overlay rides the same /simulate response
    s["housing"]["enabled"] = True
    s["housing"]["purchase_age"] = s["sim"]["start_year"] - s["profile"]["birth_year"] + 2
    on = client.post("/simulate", json=s).json()
    assert len(on["home_value_real"]) == len(on["ages"]) + 1
    assert len(on["home_equity_real"]) == len(on["ages"]) + 1
    assert set(on["net_worth_incl_home"]) == {"p5", "p25", "p50", "p75", "p95"}


def test_simulate_rejects_invalid_scenario_with_400(client):
    s = small_scenario(client)
    s["profile"]["horizon_age"] = 5  # no years to simulate
    resp = client.post("/simulate", json=s)
    assert resp.status_code == 400
    assert "horizon" in resp.json()["detail"]


def test_simulate_carries_distribution_metrics(client):
    s = small_scenario(client)
    body = client.post("/simulate", json=s).json()
    n = s["sim"]["n_paths"]
    assert len(body["ending_balance"]["real"]) == n
    assert len(body["ending_balance"]["nominal"]) == n
    assert len(body["spending_distribution"]["total_real"]) == n
    assert len(body["spending_distribution"]["years_in_cut"]) == n
    assert len(body["max_drawdown"]) == n
    assert len(body["sequence_scatter"]["first_window_return"]) == n
    assert len(body["sequence_scatter"]["survived"]) == n
    ci = body["success_ci"]
    assert ci["lo"] <= ci["rate"] <= ci["hi"] and ci["n_paths"] == n
    ar = body["age_at_ruin"]
    assert ar["total_paths"] == n
    assert ar["success_paths"] + sum(ar["counts"]) == n


def test_max_spend_endpoint(client):
    s = small_scenario(client)
    body = client.post("/simulate/max-spend", json={"scenario": s, "n_paths": 200}).json()
    assert body["max_scale"] >= 0.0
    assert body["max_living_annual"] == pytest.approx(body["max_scale"] * body["base_living_annual"])


def test_surface_endpoint(client):
    s = small_scenario(client)
    body = client.post("/simulate/surface", json={
        "scenario": s, "ages": [s["sim"]["start_year"] - s["profile"]["birth_year"] + 5],
        "spending_scales": [0.9, 1.1], "n_paths": 200,
    }).json()
    assert len(body["matrix"]) == 2 and len(body["matrix"][0]) == 1
    assert all(0.0 <= c <= 1.0 for row in body["matrix"] for c in row)


def test_sensitivity_endpoint(client):
    s = small_scenario(client)
    body = client.post("/simulate/sensitivity", json={"scenario": s, "n_paths": 200}).json()
    assert len(body["entries"]) == 7
    swings = [abs(e["high_success"] - e["low_success"]) for e in body["entries"]]
    assert swings == sorted(swings, reverse=True)


def test_levers_endpoint_returns_plans_the_app_can_open(client):
    s = small_scenario(client)
    base = client.post("/simulate/standing", json={"scenario": s, "n_paths": 50}).json()
    body = client.post("/simulate/levers", json={"scenario": s, "base": base, "n_paths": 50}).json()
    assert body["base_success"] == base["base_success"]
    assert {"spend_less_now", "earn_more"} <= {m["id"] for m in body["moves"]}
    first = body["moves"][0]["scenario"]
    assert first["expense_sections"] == s["expense_sections"]
    assert client.put("/scenarios/Tried", json=first).status_code == 200


def test_blank_plan_has_nothing_filled_in(client):
    s = client.get("/blank").json()
    assert s["accounts"] == s["expense_streams"] == s["income_streams"] == s["liabilities"] == []
    assert s["income"]["gross_salary"] == 0
    assert s["sim"]["start_year"] >= 2026


def test_stress_endpoint(client):
    s = small_scenario(client)
    body = client.post("/simulate/stress", json={
        "scenario": s, "shock_age": 30, "duration": 3, "n_paths": 200,
    }).json()
    assert body["stressed_success"] <= body["base_success"] + 1e-9


def test_tax_regime_endpoint(client):
    s = small_scenario(client)
    body = client.post("/simulate/tax-regime", json={
        "scenario": s, "sunset_age": 50, "n_paths": 200,
    }).json()
    assert body["stressed_success"] <= body["base_success"] + 1e-9
    assert body["stressed_lifetime_tax_real"] >= body["base_lifetime_tax_real"]


def test_sweep_monotone_ish(client):
    s = small_scenario(client)
    resp = client.post("/simulate/sweep",
                       json={"scenario": s, "ages": [40, 50, 60], "n_paths": 200}).json()
    sweep = {int(k): v for k, v in resp["sweep"].items()}
    assert sweep[60] >= sweep[40]  # retiring later can't hurt


def test_freedom_metrics(client):
    s = small_scenario(client)
    body = client.post("/simulate/freedom", json={"scenario": s, "n_paths": 200}).json()
    assert body["fire_number_simple"] == pytest.approx(25 * body["annual_retirement_expenses"])
    assert body["fire_number_mc"] is None or body["fire_number_mc"] > 0
    assert body["coast"]["coast_number"] > 0


def test_horizons_endpoint(client):
    s = small_scenario(client)
    body = client.post("/simulate/horizons", json={"scenario": s, "n_paths": 200}).json()
    success = {int(k): v for k, v in body["success"].items()}
    assert sorted(success) == body["cutoffs"] == [85, 90, 95, 100]
    # a longer horizon can only lower (or hold) the success probability
    assert success[85] >= success[90] >= success[95] >= success[100]
    assert body["horizon_age"] == s["profile"]["horizon_age"]


def test_scenario_crud(client):
    s = small_scenario(client)
    assert client.get("/scenarios").json() == []
    client.put("/scenarios/My Plan", json=s)
    names = [x["name"] for x in client.get("/scenarios").json()]
    assert names == ["My Plan"]
    loaded = client.get("/scenarios/My Plan").json()
    assert loaded["sim"]["n_paths"] == 200
    assert client.delete("/scenarios/My Plan").json()["deleted"] == "My Plan"
    assert client.get("/scenarios/My Plan").status_code == 404


def test_scenario_roundtrips_expense_sections(client):
    s = small_scenario(client)
    s["expense_sections"] = [{"id": "later", "name": "Later Travel", "collapsed": True}]
    s["expense_streams"][0]["id"] = "expense-1"
    s["expense_streams"][0]["section_id"] = "later"
    client.put("/scenarios/Sections", json=s)
    loaded = client.get("/scenarios/Sections").json()
    assert loaded["expense_sections"] == [{"id": "later", "name": "Later Travel", "collapsed": True}]
    assert loaded["expense_streams"][0]["id"] == "expense-1"
    assert loaded["expense_streams"][0]["section_id"] == "later"


def test_expense_section_metadata_does_not_change_simulation(client):
    base = small_scenario(client)
    with_sections = deepcopy(base)
    with_sections["expense_sections"] = [
        {"id": "base", "name": "Baseline", "collapsed": False},
        {"id": "later", "name": "Later", "collapsed": True},
    ]
    for i, stream in enumerate(with_sections["expense_streams"]):
        stream["id"] = f"expense-{i}"
        stream["section_id"] = "base" if i % 2 == 0 else "later"
    a = client.post("/simulate", json=base).json()
    b = client.post("/simulate", json=with_sections).json()
    assert b["success_rate"] == pytest.approx(a["success_rate"])
    assert b["expenses_median_real"] == pytest.approx(a["expenses_median_real"])


def test_compare_runs_default_empty(client):
    assert client.get("/compare-runs").json() == []


def test_changes_to_saved_runs_at_the_same_moment_all_stick(client):
    s = small_scenario(client)
    ids = [client.post("/compare-runs", json={"name": f"run {i}", "scenario": s, "result": {}}).json()["id"]
           for i in range(4)]
    patches = [(i, patch) for i in ids for patch in ({"mcNumber": 1.0}, {"sweep": {"sweep": {}}})]
    with ThreadPoolExecutor(8) as pool:
        list(pool.map(lambda job: client.patch(f"/compare-runs/{job[0]}", json=job[1]), patches))
    runs = client.get("/compare-runs").json()
    assert all(r["mcNumber"] == 1.0 and r["sweep"] is not None for r in runs)


def test_compare_runs_create_patch_delete(client):
    s = small_scenario(client)
    result = {"success_rate": 0.91, "ages": [30, 31], "scenario_name": s["name"]}
    sweep = {"sweep": {"40": 0.82}, "threshold": 0.9, "years_to_fi": None}
    created = client.post("/compare-runs", json={
        "name": "Locked 10k",
        "description": "Higher trial-count run before changing assumptions.",
        "color": "#58a6ff",
        "active": True,
        "scenario": s,
        "result": result,
        "sweep": sweep,
        "mcNumber": 1250000,
        "source_scenario_name": "Baseline",
    }).json()

    assert created["id"].startswith("run-")
    assert created["name"] == "Locked 10k"
    assert created["description"].startswith("Higher trial-count")
    assert created["active"] is False  # new saved runs are library items first
    assert created["scenario"]["sim"]["n_paths"] == 200
    assert created["result"] == result
    assert created["sweep"] == sweep
    assert created["mcNumber"] == 1250000
    assert created["sim_n_paths"] == 200
    assert created["seed"] == s["sim"]["seed"]
    assert created["source_scenario_name"] == "Baseline"
    assert created["scenario_schema_version"] >= 1
    assert created["result_cache_version"] >= 1
    assert created["created_at"] and created["updated_at"]

    listed = client.get("/compare-runs").json()
    assert [r["id"] for r in listed] == [created["id"]]

    patched = client.patch(f"/compare-runs/{created['id']}", json={
        "active": True,
        "description": "Now selected for comparison.",
        "mcNumber": None,
    }).json()
    assert patched["active"] is True
    assert patched["description"] == "Now selected for comparison."
    assert patched["mcNumber"] is None

    assert client.delete(f"/compare-runs/{created['id']}").json()["deleted"] == created["id"]
    assert client.get("/compare-runs").json() == []
    assert client.delete(f"/compare-runs/{created['id']}").status_code == 404


def test_compare_run_rejects_invalid_scenario_payload(client):
    resp = client.post("/compare-runs", json={
        "name": "Bad",
        "scenario": None,
        "result": {"success_rate": 0.5},
    })
    assert resp.status_code == 422


def test_snapshots_upsert_by_date(client):
    client.post("/snapshots", json={"date": "2026-06-11", "balances": {"taxable": 30000}})
    client.post("/snapshots", json={"date": "2026-06-11", "balances": {"taxable": 31000}})
    snaps = client.get("/snapshots").json()
    assert len(snaps) == 1
    assert snaps[0]["balances"]["taxable"] == 31000


def test_categories_defaults_and_roundtrip(client):
    cats = client.get("/categories").json()
    slugs = [c["slug"] for c in cats]
    assert slugs[0] == "home" and "other" in slugs and len(cats) == 13
    assert all(c["essential"] for c in cats if c["slug"] in ("home", "food", "insurance"))
    # reorder + rename survives a round trip; slug is untouched
    cats[0], cats[1] = cats[1], cats[0]
    cats[0]["name"] = "Eats"
    assert client.put("/categories", json=cats).json()["saved"] == 13
    back = client.get("/categories").json()
    assert back[0]["slug"] == "utilities" and back[0]["name"] == "Eats"
    # duplicate slugs rejected
    bad = back + [back[0]]
    assert client.put("/categories", json=bad).status_code == 400


def test_snapshot_v2_spending_and_liabilities(client):
    snap = {
        "date": "2026-06-12",
        "balances": {"taxable": 1000.0},
        "spending": {"home": 16500.0, "food": 7200.0},
        "liabilities": {"Mattress": 4000.0},
    }
    client.post("/snapshots", json=snap)
    back = client.get("/snapshots").json()
    assert back[0]["spending"]["home"] == 16500.0
    assert back[0]["liabilities"]["Mattress"] == 4000.0
    # v1 snapshots (no spending/liabilities) still validate
    client.post("/snapshots", json={"date": "2026-06-13", "balances": {"cash": 5.0}})
    back = client.get("/snapshots").json()
    assert back[1]["spending"] == {} and back[1]["liabilities"] == {}


# ---------------------------------------------------------------- analysis workers

class _FakeRequest:
    """Stands in for the HTTP request: connected until told otherwise."""

    def __init__(self, gone_after_checks: int | None = None):
        self.checks, self.gone_after = 0, gone_after_checks

    async def is_disconnected(self) -> bool:
        self.checks += 1
        return self.gone_after is not None and self.checks > self.gone_after


def test_workers_give_the_same_answer_and_reject_bad_plans():
    import asyncio

    import analyses
    from analysis_pool import AnalysisPool
    from fire_engine import example_scenario

    scenario = example_scenario()
    request = analyses.HorizonsRequest(scenario=scenario, n_paths=60)
    bad = analyses.HorizonsRequest(scenario=scenario.model_copy(deep=True), n_paths=60)
    bad.scenario.sim.n_paths = 0

    async def go():
        pool = AnalysisPool(size=1)
        try:
            answer = await pool.run(_FakeRequest(), analyses.horizons, request)
            with pytest.raises(ValueError):
                await pool.run(_FakeRequest(), analyses.horizons, bad)
            # the worker survives a rejected plan
            again = await pool.run(_FakeRequest(), analyses.horizons, request)
        finally:
            pool.close()
        return answer, again

    answer, again = asyncio.run(go())
    assert answer == again == analyses.horizons(request)


def test_a_cancelled_analysis_stops_and_frees_its_worker():
    import asyncio
    import time

    import analyses
    from analysis_pool import AnalysisPool
    from fastapi import HTTPException
    from fire_engine import example_scenario

    slow = analyses.SweepRequest(scenario=example_scenario(), n_paths=4000)
    quick = analyses.HorizonsRequest(scenario=example_scenario(), n_paths=60)

    async def go():
        pool = AnalysisPool(size=1)
        try:
            await pool.run(_FakeRequest(), analyses.horizons, quick)  # start the worker
            worker = pool._idle[0]
            started = time.perf_counter()
            with pytest.raises(HTTPException):
                await pool.run(_FakeRequest(gone_after_checks=1), analyses.sweep_part, slow)
            stopped_after = time.perf_counter() - started
            await pool.run(_FakeRequest(), analyses.horizons, quick)
            assert pool._idle == [worker]  # same process, still working
            return stopped_after
        finally:
            pool.close()

    assert asyncio.run(go()) < 8.0  # the whole sweep takes far longer


def test_plans_from_an_older_version_are_backed_up_once(client, tmp_path):
    import main as server_main
    old = {**small_scenario(client), "schema_version": 10}
    (tmp_path / "scenarios").mkdir()
    # 1.0 wrote files in the Windows default encoding
    old["name"] = "Café"
    (tmp_path / "scenarios" / "Mine.json").write_text(
        json.dumps(old, ensure_ascii=False), encoding="cp1252")
    (tmp_path / "snapshots.json").write_text("[]")
    before = (tmp_path / "scenarios" / "Mine.json").read_bytes()

    with TestClient(server_main.app, base_url="http://127.0.0.1") as started:
        assert started.get("/scenarios/Mine").json()["name"] == "Café"
        assert started.put("/scenarios/Mine", json=old).status_code == 200
    backup = tmp_path / "backup-schema-10"
    assert (backup / "scenarios" / "Mine.json").read_bytes() == before
    assert (backup / "snapshots.json").exists()
    saved = json.loads((tmp_path / "scenarios" / "Mine.json").read_text(encoding="utf-8"))
    assert saved["schema_version"] == server_main.SCHEMA_VERSION

    with TestClient(server_main.app):
        pass  # a second start leaves the backup alone
    assert (backup / "scenarios" / "Mine.json").read_bytes() == before


def test_a_new_install_makes_no_backup(client, tmp_path):
    import main as server_main
    client.put("/workspace", json=small_scenario(client))
    with TestClient(server_main.app):
        pass
    assert [f.name for f in tmp_path.iterdir()] == ["workspace.json"]


def test_any_character_in_a_plan_survives_saving(client):
    plan = small_scenario(client)
    plan["expense_streams"][0]["name"] = "Rent → mortgage 🏠"
    assert client.put("/workspace", json=plan).status_code == 200
    assert client.get("/workspace").json()["expense_streams"][0]["name"] == "Rent → mortgage 🏠"


# ---------------------------------------------------------------- damaged files

DAMAGED = ["", "{ not json", "[1, 2]", '"text"', '{"accounts": 5}']


def kept_copies(folder: Path, name: str) -> list[str]:
    return [f.read_text() for f in folder.glob(f"{name}.unreadable-*")]


@pytest.mark.parametrize("damage", DAMAGED)
def test_a_damaged_workspace_is_reported_and_never_erased(client, tmp_path, damage):
    (tmp_path / "workspace.json").write_text(damage)
    assert client.get("/workspace").status_code == 409
    assert "Workspace" in client.get("/file-problems").json()[0]
    assert (tmp_path / "workspace.json").read_text() == damage  # reading changes nothing
    client.put("/workspace", json=small_scenario(client))
    assert client.get("/workspace").status_code == 200
    client.put("/workspace", json=small_scenario(client))  # a good file is simply replaced
    assert kept_copies(tmp_path, "workspace.json") == [damage]


def test_a_plan_from_a_newer_version_survives_saving_over_it(client, tmp_path):
    newer = json.dumps({**small_scenario(client), "schema_version": 999, "new_idea": 1})
    (tmp_path / "scenarios").mkdir()
    (tmp_path / "scenarios" / "Plan.json").write_text(newer)
    assert client.get("/scenarios/Plan").status_code == 409
    assert client.put("/scenarios/Plan", json=small_scenario(client)).status_code == 200
    assert kept_copies(tmp_path / "scenarios", "Plan.json") == [newer]
    assert [s["name"] for s in client.get("/scenarios").json()] == ["Plan"]


@pytest.mark.parametrize("damage", ["", "{}", "[1]", "[{", "[{}]", "[" * 100_000])
@pytest.mark.parametrize("name, read, save", [
    ("compare_runs.json", "/compare-runs", lambda c: c.post("/compare-runs", json={
        "name": "Run", "scenario": small_scenario(c), "result": {}})),
    ("snapshots.json", "/snapshots", lambda c: c.post("/snapshots", json={"date": "2026-01-01"})),
    ("categories.json", "/categories", lambda c: c.put("/categories", json=[
        {"slug": "home", "name": "Home"}])),
])
def test_damaged_records_are_reported_and_never_erased(client, tmp_path, damage, name, read, save):
    (tmp_path / name).write_text(damage)
    assert client.get(read).status_code == 200
    assert len(client.get("/file-problems").json()) == 1
    assert save(client).status_code == 200
    assert len(client.get(read).json()) == 1
    assert kept_copies(tmp_path, name) == [damage]


def test_one_damaged_plan_does_not_hide_the_others(client, tmp_path):
    client.put("/scenarios/Good", json=small_scenario(client))
    for i, damage in enumerate(DAMAGED[:4]):
        (tmp_path / "scenarios" / f"Bad {i}.json").write_text(damage)
    assert [s["name"] for s in client.get("/scenarios").json()] == ["Good"]
    assert len(client.get("/file-problems").json()) == 4


def test_a_full_disk_is_explained_and_leaves_no_half_file(client, tmp_path, monkeypatch):
    s = small_scenario(client)
    client.put("/workspace", json=s)

    def full(_fd):
        raise OSError(errno.ENOSPC, "No space left on device")
    monkeypatch.setattr(os, "fsync", full)
    answer = client.put("/workspace", json={**s, "name": "Changed"})
    assert answer.status_code == 507 and "disk is full" in answer.json()["detail"]
    assert [f.name for f in tmp_path.iterdir()] == ["workspace.json"]
    assert client.get("/workspace").json()["name"] == s["name"]


@pytest.mark.parametrize("refusals", [2, 100])
def test_saving_gets_past_a_program_that_holds_the_file(client, tmp_path, monkeypatch, refusals):
    """On Windows a virus scanner or sync client can block replacing a file, briefly or not."""
    s = small_scenario(client)
    client.put("/workspace", json=s)
    replace, tries = os.replace, []

    def held(source, target):
        tries.append(target)
        if len(tries) <= refusals:
            raise PermissionError(errno.EACCES, "in use by another program")
        replace(source, target)
    monkeypatch.setattr(os, "replace", held)
    assert client.put("/workspace", json={**s, "name": "Changed"}).status_code == 200
    assert client.get("/workspace").json()["name"] == "Changed"
    assert [f.name for f in tmp_path.iterdir()] == ["workspace.json"]


def test_the_page_can_read_an_unexpected_error(client, monkeypatch):
    """Without the CORS headers it would look as if the engine had gone away."""
    def crash(*_args):
        raise KeyError("a bug")
    monkeypatch.setattr(sys.modules["main"], "run", crash)
    answer = client.post("/simulate", json=small_scenario(client),
                         headers={"origin": "tauri://localhost"})
    assert answer.status_code == 500 and "internal error" in answer.json()["detail"]
    assert answer.headers["access-control-allow-origin"] == "tauri://localhost"


def test_the_engine_starts_without_a_usable_data_folder(tmp_path):
    """So that the window can say what is wrong."""
    in_the_way = tmp_path / "data"
    in_the_way.write_text("a file, not a folder")
    code = ("import main; main.log_to_file(); from fastapi.testclient import TestClient; "
            "c = TestClient(main.app, base_url='http://127.0.0.1'); "
            "print(c.put('/workspace', json=c.get('/defaults').json()).json()['detail'])")
    ran = subprocess.run([sys.executable, "-c", code], cwd=Path(__file__).parent, text=True,
                         capture_output=True, env={**os.environ, "FIRE_DATA_DIR": str(in_the_way)})
    assert "could not use its data folder" in ran.stdout, ran.stderr


@pytest.mark.parametrize("name", ["nul", "COM1", "x" * 101, "!!"])
def test_names_that_cannot_be_files_are_refused(client, name):
    response = client.put(f"/scenarios/{name}", json=small_scenario(client))
    assert response.status_code == 400


# ---------------------------------------------------------------- extreme inputs

@pytest.mark.parametrize("section, field, value", [
    ("profile", "horizon_age", 10**9), ("profile", "birth_year", -(10**9)),
    ("sim", "n_paths", 10**9), ("inflation", "mean", -1.0),
    ("income", "real_growth", 1e308), ("inflation", "sigma", -1.0),
])
def test_extreme_inputs_get_an_answer_not_a_crash(client, section, field, value):
    s = small_scenario(client)
    s[section][field] = value
    for path, body in (("/simulate", s), ("/simulate/standing", {"scenario": s, "n_paths": 50})):
        response = client.post(path, json=body)
        assert response.status_code in (200, 400)
        if response.status_code == 400:
            assert response.json()["detail"]


def test_a_worker_that_died_while_waiting_is_replaced():
    import asyncio

    import analyses
    from analysis_pool import AnalysisPool
    from fire_engine import example_scenario

    class Page:
        async def is_disconnected(self):
            return False

    async def scenario():
        pool = AnalysisPool(size=1)
        request = analyses.HorizonsRequest(scenario=example_scenario(), n_paths=20)
        try:
            first = await pool.run(Page(), analyses.horizons, request)
            pool._idle[0].process.kill()
            pool._idle[0].process.join()
            assert await pool.run(Page(), analyses.horizons, request) == first
        finally:
            pool.close()
    asyncio.run(scenario())


# ---------------------------------------------------------------- other sites

def test_only_the_app_window_may_use_the_engine(client):
    snapshot = json.dumps({"date": "2026-01-01"})
    for origin in ("https://evil.example", "http://localhost:9999", "null"):
        for content_type in ("text/plain", "application/json"):
            sent = client.post("/snapshots", content=snapshot,
                               headers={"origin": origin, "content-type": content_type})
            assert sent.status_code == 403
    assert client.get("/snapshots").json() == []
    allowed = client.post("/snapshots", content=snapshot, headers={
        "origin": "http://tauri.localhost", "content-type": "application/json"})
    assert allowed.status_code == 200
    assert allowed.headers["access-control-allow-origin"] == "http://tauri.localhost"


def test_a_site_posing_as_this_computer_is_refused(client):
    assert client.get("/workspace", headers={"host": "evil.example:8765"}).status_code == 400
    assert client.get("/health", headers={"host": "localhost:8765"}).status_code == 200


def test_the_engine_works_as_the_app_starts_it_and_stops_with_the_app(tmp_path):
    with socket.socket() as s:
        s.bind(("127.0.0.1", 0))
        port = s.getsockname()[1]
    engine = subprocess.Popen(
        [sys.executable, str(Path(__file__).parent / "main.py")], stdin=subprocess.PIPE,
        stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL,
        env={**os.environ, "FIRE_PORT": str(port), "FIRE_DATA_DIR": str(tmp_path),
             "FIRE_EXIT_WITH_PARENT": "1", "FIRE_WORKERS": "2"})
    try:
        for _ in range(200):
            try:
                assert httpx.get(f"http://127.0.0.1:{port}/health").json()["ok"]
                break
            except httpx.TransportError:
                time.sleep(0.05)
        assert engine.poll() is None
        # On Windows the workers once never started, because of how we wait for the app.
        plan = httpx.get(f"http://127.0.0.1:{port}/defaults").json()
        answer = httpx.post(f"http://127.0.0.1:{port}/simulate/horizons", timeout=30,
                            json={"scenario": plan, "n_paths": 50})
        assert answer.json()["cutoffs"]
        engine.stdin.close()  # what the system does when the app's process ends
        assert engine.wait(timeout=10) == 0
    finally:
        engine.kill()


@pytest.mark.parametrize("workers", [1, 3, 50])
def test_sharing_the_ages_between_workers_changes_nothing(workers):
    import analyses
    from fire_engine import example_scenario, metrics

    scenario = example_scenario()
    ages = metrics.sweep_ages(scenario)
    request = analyses.SweepRequest(scenario=scenario, ages=ages, n_paths=20)
    shares = analyses.share_ages(ages, workers)
    assert sorted(sum(shares, [])) == ages
    parts = [analyses.sweep_part(request.model_copy(update={"ages": s})) for s in shares]
    whole = metrics.retirement_sweep_full(scenario, n_paths=20)
    merged = analyses.merge_sweep(request, parts)
    assert merged["sweep"] == whole["success"] and list(merged["sweep"]) == ages
    assert merged["estate_p50"] == whole["estate_p50"]

    ages = metrics.surface_ages(scenario)
    request = analyses.SurfaceRequest(scenario=scenario, n_paths=20)
    parts = [analyses.surface_part(request.model_copy(update={"ages": s}))
             for s in analyses.share_ages(ages, workers)]
    assert analyses.merge_surface(ages, parts) == metrics.success_surface(scenario, n_paths=20)


def test_a_plan_too_old_for_the_age_charts_gets_empty_ones(client):
    s = small_scenario(client)
    s["profile"]["birth_year"] = s["sim"]["start_year"] - 75
    assert client.post("/simulate/sweep", json={"scenario": s, "n_paths": 20}).json()["sweep"] == {}
    surface = client.post("/simulate/surface", json={"scenario": s, "n_paths": 20}).json()
    assert surface["ages"] == [] and not any(surface["matrix"])


def test_choice_and_protection_endpoints(client):
    s = client.get("/defaults").json()
    s["children"] = [{"birth_year": 2020, "annual_cost": 10000}]
    s["relocations"] = [{"start_age": 50, "state_tax_rate": 0.0}]
    r = client.post("/simulate/choice",
                    json={"scenario": s, "question": "saving", "n_paths": 50}).json()
    assert [o["id"] for o in r["options"]] == ["traditional", "roth"]
    assert client.post("/simulate/choice", json={
        "scenario": s, "question": "lottery"}).status_code == 422
    r = client.post("/simulate/protection", json={"scenario": s, "n_paths": 50}).json()
    assert r["people"][0]["who"] == "you" and "cover" in r["people"][0]["life"]


def test_a_plan_with_children_is_newer_than_versions_that_would_drop_them(client):
    s = {**small_scenario(client), "children": [{"birth_year": 2020, "annual_cost": 9000}]}
    client.put("/scenarios/Family", json=s)
    saved = client.get("/scenarios/Family").json()
    assert saved["schema_version"] > 11 and saved["children"]
