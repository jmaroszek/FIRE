"""Two reality checks on the success rate: how likely you are to be alive when a
plan fails, and how the plan would have done in each stretch of actual history."""

from __future__ import annotations

import json
from functools import lru_cache
from pathlib import Path

import numpy as np

from ..engine import SimResult, run
from ..sampling import historical_cohorts
from ..scenario import Scenario

LIFE_TABLE = Path(__file__).parent.parent / "data" / "life_table.json"


@lru_cache(maxsize=None)
def _death_rates(table: str) -> np.ndarray:
    """Chance of dying within the year at each age, 0 to 119."""
    raw = json.loads(LIFE_TABLE.read_text(encoding="utf-8"))
    male, female = np.array(raw["male"]), np.array(raw["female"])
    return {"male": male, "female": female}.get(table, (male + female) / 2)


def chance_alive(table: str, from_age: int, ages: np.ndarray) -> np.ndarray:
    """Chance that someone alive at `from_age` is still alive at each of `ages`."""
    rates = np.append(_death_rates(table), 1.0)
    survive = np.concatenate(([1.0], np.cumprod(1.0 - rates[from_age:])))
    return survive[np.clip(np.asarray(ages) - from_age, 0, len(survive) - 1)]


def longevity_odds(result: SimResult) -> dict:
    """Weigh each failure by the odds of living to see it. A plan that runs dry at 88
    has only failed you if you reach 88. For a couple, either of you being alive counts."""
    ages, partner = result.ages, result.scenario.partner
    alive = chance_alive(result.scenario.profile.life_table, int(ages[0]), ages)
    if partner.enabled:
        partner_now = result.scenario.sim.start_year - partner.birth_year
        theirs = chance_alive(partner.life_table, partner_now, partner_now + np.arange(len(ages)))
        alive = 1.0 - (1.0 - alive) * (1.0 - theirs)
    failed = result.fail.any(axis=1)
    first = result.fail.argmax(axis=1)
    broke_while_alive = np.where(failed, alive[first], 0.0)
    return {
        "alive": alive.tolist(),
        "alive_at_horizon": float(alive[-1]),
        "money_outlasts_you": float(1.0 - broke_while_alive.mean()),
    }


def history_test(scenario: Scenario) -> dict:
    """The plan started in every calendar year with enough data behind it, labeled by
    the year retirement would have begun."""
    first_years, paths = historical_cohorts(scenario)
    if len(first_years) == 0:
        return {"retirement_years": [], "ending_real": [], "failed_age": [],
                "survived": 0, "total": 0}
    r = run(scenario, paths=paths)
    failed = r.fail.any(axis=1)
    if r.legacy_met is not None:
        ok = ~failed & r.legacy_met
    else:
        ok = ~failed
    first = r.fail.argmax(axis=1)
    offset = max(scenario.retirement_age - scenario.start_age, 0)
    return {
        "retirement_years": (first_years + offset).tolist(),
        "ending_real": (r.net_worth[:, -1] / r.cum_inflation[:, -1]).tolist(),
        "failed_age": [int(r.ages[i]) if f else None for i, f in zip(first, failed)],
        "survived": int(ok.sum()),
        "total": int(len(ok)),
    }
