"""The slower analyses behind the Freedom, Cash Flow, Taxes and Accounts charts.

Each takes one request model and returns plain JSON-ready data, so analysis_pool can
run it in another process.
"""

from __future__ import annotations

from typing import Optional

from pydantic import BaseModel

from fire_engine import Scenario
from fire_engine import metrics as m


def share_ages(ages: list[int], parts: int) -> list[list[int]]:
    """Split candidate retirement ages between workers, taking turns: young ages take
    longer to simulate than old ones."""
    return [ages[i::parts] for i in range(min(parts, len(ages)))] or [[]]


class HorizonsRequest(BaseModel):
    scenario: Scenario
    n_paths: int = 1000


def horizons(req: HorizonsRequest) -> dict:
    """Success probability at several horizon cutoffs (85/90/95/100) from one
    run to the latest cutoff — how much work the fixed-horizon choice is doing."""
    return m.horizon_sensitivity(req.scenario, n_paths=req.n_paths)


class SweepRequest(BaseModel):
    scenario: Scenario
    ages: Optional[list[int]] = None
    n_paths: int = 1000


def sweep_part(req: SweepRequest) -> dict:
    return m.retirement_sweep_full(req.scenario, ages=req.ages, n_paths=req.n_paths)


def merge_sweep(req: SweepRequest, parts: list[dict]) -> dict:
    full = {series: dict(sorted(pair for part in parts for pair in part[series].items()))
            for series in parts[0]}
    success = full["success"]
    threshold = req.scenario.sim.success_threshold
    return {
        "sweep": success,
        "estate_p25": full["estate_p25"],
        "estate_p50": full["estate_p50"],
        "estate_p75": full["estate_p75"],
        "threshold": threshold,
        "years_to_fi": m.years_to_fi(success, threshold, req.scenario.start_age),
        "horizon_age": req.scenario.profile.horizon_age,
    }


class FreedomRequest(BaseModel):
    scenario: Scenario
    n_paths: int = 1000


def freedom(req: FreedomRequest) -> dict:
    s = req.scenario
    current_total = sum(a.balance for a in s.accounts)
    fire_simple = m.fire_number_simple(s)
    fire_mc = m.fire_number_mc(s, n_paths=req.n_paths)
    coast = m.coast_fire(s, n_paths=req.n_paths)
    return {
        "current_total": current_total,
        "fire_number_simple": fire_simple,
        "fire_progress_simple": current_total / fire_simple if fire_simple else None,
        "fire_number_mc": fire_mc,
        "fire_progress_mc": current_total / fire_mc if fire_mc else None,
        "success_threshold": s.sim.success_threshold,
        "coast": coast,
        "annual_retirement_expenses": m.annual_retirement_expenses(s, s.retirement_age),
    }


class MaxSpendRequest(BaseModel):
    scenario: Scenario
    n_paths: int = 1000


def max_spend(req: MaxSpendRequest) -> dict:
    return m.max_sustainable_spend(req.scenario, n_paths=req.n_paths)


class SurfaceRequest(BaseModel):
    scenario: Scenario
    ages: Optional[list[int]] = None
    spending_scales: Optional[list[float]] = None
    n_paths: int = 800


def surface_part(req: SurfaceRequest) -> dict:
    return m.success_surface(req.scenario, ages=req.ages,
                             spending_scales=req.spending_scales, n_paths=req.n_paths)


def merge_surface(ages: list[int], parts: list[dict]) -> dict:
    """Put the columns (one for each age) that the workers found back in order."""
    columns = {age: [row[j] for row in part["matrix"]]
               for part in parts for j, age in enumerate(part["ages"])}
    rows = range(len(parts[0]["spending_scales"]))
    return {**parts[0], "ages": ages, "matrix": [[columns[age][i] for age in ages] for i in rows]}


class SensitivityRequest(BaseModel):
    scenario: Scenario
    n_paths: int = 2000


def sensitivity(req: SensitivityRequest) -> dict:
    return m.sensitivity_tornado(req.scenario, n_paths=req.n_paths)


class StandingRequest(BaseModel):
    scenario: Scenario
    n_paths: int = 1000


def standing(req: StandingRequest) -> dict:
    return m.standing(req.scenario, n_paths=req.n_paths)


class Standing(BaseModel):
    base_success: float
    base_earliest_age: Optional[int]
    locked_savings: bool


class LeversRequest(BaseModel):
    scenario: Scenario
    base: Standing  # from /simulate/standing, for the same plan and n_paths
    n_paths: int = 1000
    part: int = 0
    parts: int = 1


def try_moves(req: LeversRequest) -> list[dict]:
    return m.try_moves(req.scenario, req.base.model_dump(), req.n_paths, req.part, req.parts)


class StressRequest(BaseModel):
    scenario: Scenario
    shock_age: int
    duration: float = 1.0  # years; fractional allowed (e.g. 0.5 ≈ six months)
    n_paths: int = 2000


def stress(req: StressRequest) -> dict:
    return m.income_stress(req.scenario, shock_age=req.shock_age,
                           duration=req.duration, n_paths=req.n_paths)


class StressEarliestRequest(BaseModel):
    scenario: Scenario
    shock_age: int
    duration: float = 1.0
    n_paths: int = 800


def stress_earliest(req: StressEarliestRequest) -> dict:
    return m.income_stress_earliest(req.scenario, shock_age=req.shock_age,
                                    duration=req.duration, n_paths=req.n_paths)


class TaxRegimeRequest(BaseModel):
    scenario: Scenario
    sunset_age: int
    bracket_rate_mult: float = 1.15
    std_deduction_mult: float = 0.5
    n_paths: int = 2000


def tax_regime(req: TaxRegimeRequest) -> dict:
    return m.tax_regime_stress(req.scenario, sunset_age=req.sunset_age,
                               bracket_rate_mult=req.bracket_rate_mult,
                               std_deduction_mult=req.std_deduction_mult,
                               n_paths=req.n_paths)


class BridgeCrashRequest(BaseModel):
    scenario: Scenario
    drop: float = 0.30
    years: int = 2
    n_paths: int = 2000


def bridge_crash(req: BridgeCrashRequest) -> dict:
    return m.bridge_crash_stress(req.scenario, drop=req.drop, years=req.years,
                                 n_paths=req.n_paths)


class LadderSavingsRequest(BaseModel):
    scenario: Scenario
    n_paths: int = 1000


def ladder_savings(req: LadderSavingsRequest) -> dict:
    return m.ladder_tax_savings(req.scenario, n_paths=req.n_paths)


class ChoiceRequest(BaseModel):
    scenario: Scenario
    question: m.Question
    n_paths: int = 1000


def choice(req: ChoiceRequest) -> dict:
    return m.choice(req.scenario, req.question, n_paths=req.n_paths)


class ProtectionRequest(BaseModel):
    scenario: Scenario
    n_paths: int = 500


def protection(req: ProtectionRequest) -> dict:
    return m.protection(req.scenario, n_paths=req.n_paths)
