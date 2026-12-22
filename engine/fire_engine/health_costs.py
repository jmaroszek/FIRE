"""Income-linked health costs: the ACA premium credit and Medicare surcharges."""

from __future__ import annotations

import numpy as np

ACA_CLIFF_FPL = 4.0  # current law: no premium credit above 400% of the poverty line
# Aim a little under the cliff when capping conversions: one dollar over costs the
# whole credit, and real-world MAGI is never known to the dollar in December.
ACA_CLIFF_MARGIN = 0.99

# The enhanced 2021-2025 schedule, kept as a what-if for a legislated return.
ENHANCED_ACA_PCT = ((0.0, 0.0), (1.5, 0.0), (2.0, 0.02), (2.5, 0.04), (3.0, 0.06), (4.0, 0.085))


def aca_subsidy(magi: np.ndarray, fpl: np.ndarray, benchmark: np.ndarray,
                 actual: np.ndarray, rules: str,
                 table: tuple[tuple[float, float], ...]) -> np.ndarray:
    """Annual premium tax credit: the benchmark premium less the expected
    contribution, never more than the premium actually paid.

    `current_law` applies the plan year's applicable-percentage table and pays
    nothing above 400% of the poverty line. `enhanced` is the 2021-2025 schedule,
    capped at 8.5% of MAGI with no cliff. Below 100% FPL current law offers
    Medicaid (in most states) instead of a credit; the lowest percentage stands
    in for it, since either way the household pays close to nothing.
    """
    ratio = magi / np.maximum(fpl, 1.0)
    xs, ys = zip(*(ENHANCED_ACA_PCT if rules == "enhanced" else table))
    subsidy = np.clip(benchmark - np.interp(ratio, xs, ys) * magi, 0.0, actual)
    if rules != "enhanced":
        subsidy = np.where(ratio > ACA_CLIFF_FPL, 0.0, subsidy)
    return subsidy


def irmaa_surcharge(magi: np.ndarray, brackets, infl: np.ndarray) -> np.ndarray:
    """Step-function Medicare surcharge: the highest bracket whose (inflation-
    scaled) threshold MAGI exceeds sets the annual Part B + D surcharge."""
    surcharge = np.zeros_like(magi)
    for b in brackets:  # brackets ascending; last exceeded wins
        surcharge = np.where(magi > b.magi_threshold * infl, b.annual_surcharge * infl, surcharge)
    return surcharge
