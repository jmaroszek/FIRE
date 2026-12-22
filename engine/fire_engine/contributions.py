"""Contribution limits, the savings waterfall and the employer match."""

from __future__ import annotations

import json
from functools import lru_cache
from pathlib import Path

import numpy as np

from .scenario import AccountType, WaterfallStep
from .constants import MEDICARE_AGE
from .taxes import nearest_published_year

DATA_DIR = Path(__file__).parent / "data"


@lru_cache(maxsize=None)
def _raw_limits() -> dict:
    return json.loads((DATA_DIR / "limits.json").read_text())["years"]


def load_limits(plan_year: int | None = None) -> dict:
    """Contribution limits for a plan starting in `plan_year` (newest when None)."""
    years = _raw_limits()
    return years[str(nearest_published_year(years, plan_year))]


def contribution_limits(age: int, infl: np.ndarray, coverage: str,
                         plan_year: int | None = None) -> dict[str, np.ndarray]:
    lim = load_limits(plan_year)
    k401 = lim["employee_401k"]
    if 60 <= age <= 63:
        k401 += lim["employee_401k_catchup_60_63"]
    elif age >= 50:
        k401 += lim["employee_401k_catchup_50"]
    ira = lim["ira"] + (lim["ira_catchup_50"] if age >= 50 else 0)
    hsa = lim["hsa_self_only"] if coverage == "self_only" else lim["hsa_family"]
    if age >= 55:
        hsa += lim["hsa_catchup_55"]
    if age >= MEDICARE_AGE:
        hsa = 0  # no contributions once enrolled, which the plan assumes happens at 65
    return {"401k": k401 * infl, "ira": ira * infl, "hsa": hsa * infl}


_LIMIT_GROUP = {
    AccountType.trad_401k: "401k",
    AccountType.roth_401k: "401k",
    AccountType.trad_ira: "ira",
    AccountType.roth_ira: "ira",
    AccountType.hsa: "hsa",
}
_PRETAX_TYPES = (AccountType.trad_401k, AccountType.trad_ira, AccountType.hsa)


def allocate_waterfall(
    available: np.ndarray,
    steps: list[WaterfallStep],
    limits: dict[str, np.ndarray],
    match_pct: float,
    wages: np.ndarray,
    infl: np.ndarray,
    match_wages: np.ndarray | None = None,
) -> tuple[dict[AccountType, np.ndarray], np.ndarray, np.ndarray]:
    """Allocate positive free cash flow down the waterfall.

    Returns (contributions by account type, pretax total, employer match).
    Pure function of the inputs; capped by group limits and available cash.
    The employer match is keyed off `match_wages` (the primary salary) so
    secondary income streams don't inflate the match; defaults to `wages`.
    """
    if match_wages is None:
        match_wages = wages
    remaining = np.maximum(available, 0.0).copy()
    group_left = {k: v.copy() for k, v in limits.items()}
    contrib: dict[AccountType, np.ndarray] = {}

    for step in steps:
        group = _LIMIT_GROUP.get(step.account)
        cap = group_left[group] if group else np.full_like(remaining, np.inf)
        if step.kind == "to_match":
            want = np.minimum(match_pct * match_wages, cap)
        elif step.kind == "fixed":
            want = np.minimum((step.amount or 0.0) * infl, cap)
        else:  # max
            want = cap
        take = np.minimum(want, remaining)
        contrib[step.account] = contrib.get(step.account, 0) + take
        if group:
            group_left[group] = cap - take
        remaining -= take

    pretax = sum(
        (v for k, v in contrib.items() if k in _PRETAX_TYPES),
        start=np.zeros_like(remaining),
    )
    employee_401k = sum(
        (v for k, v in contrib.items() if k in (AccountType.trad_401k, AccountType.roth_401k)),
        start=np.zeros_like(remaining),
    )
    # Dollar-for-dollar up to the cap: contributing less earns less.
    match = np.minimum(employee_401k, match_pct * match_wages)
    return contrib, pretax, match
