"""Children year by year: what they cost, who is on the tax return, and how the college
fund is invested. None of it depends on the markets, so it is worked out once."""

from __future__ import annotations

from dataclasses import dataclass

import numpy as np

from .scenario import ADULT_AGE, CHILDCARE_END_AGE, Child, Scenario
from .taxes import Dependents, TaxTables

CREDIT_END_AGE = 17  # the child tax credit stops the year a child turns 17
DEPENDENT_END_AGE = 19  # later for a student
# A child is paid 75% of a parent's full benefit after a death, until 18 (20 CFR 404.353).
CHILD_SURVIVOR_SHARE = 0.75
# How a typical age-based 529 plan shifts: 10% stocks at college, 5 points more for each
# year before it, up to 90%.
COLLEGE_STOCKS_AT_START = 0.10
COLLEGE_STOCKS_PER_YEAR = 0.05
COLLEGE_STOCKS_MOST = 0.90


@dataclass(frozen=True)
class Family:
    """One entry per simulated year. Money is in today's dollars."""

    upbringing: np.ndarray
    college: np.ndarray
    under_17: np.ndarray
    dependents: np.ndarray
    minors: np.ndarray  # under 18
    # The college fund is paid into before this year, and closed in the year after the
    # last one with college costs. Both are 0 when no college lies ahead.
    save_until: int
    close_at: int

    def on_tax_return(self, t: int) -> Dependents | None:
        n = int(self.dependents[t])
        if n == 0:
            return None
        young = int(self.under_17[t])
        return Dependents(under_17=young, older=n - young)

    def college_stocks(self, t: int) -> float:
        """Share of the college fund in stocks. The rest is in bonds."""
        years_away = max(int(np.argmax(self.college[t:] > 0)), 0)
        return min(COLLEGE_STOCKS_AT_START + COLLEGE_STOCKS_PER_YEAR * years_away,
                   COLLEGE_STOCKS_MOST)


def _last_age_as_dependent(child: Child) -> int:
    """18, or the last year of college."""
    studies = child.college_annual > 0 and child.college_years > 0
    return max(DEPENDENT_END_AGE - 1, ADULT_AGE + child.college_years - 1 if studies else 0)


def family(scenario: Scenario) -> Family:
    T = scenario.n_years
    years = scenario.sim.start_year + np.arange(T)
    upbringing, college = np.zeros(T), np.zeros(T)
    under_17, dependents, minors = (np.zeros(T, dtype=int) for _ in range(3))
    save_until = 0
    for child in scenario.children:
        age = years - child.birth_year
        born = age >= 0
        upbringing += child.annual_cost * (born & (age < ADULT_AGE))
        upbringing += child.childcare_annual * (born & (age < CHILDCARE_END_AGE))
        studying = (age >= ADULT_AGE) & (age < ADULT_AGE + child.college_years)
        college += child.college_annual * studying
        under_17 += born & (age < CREDIT_END_AGE)
        dependents += born & (age <= _last_age_as_dependent(child))
        minors += born & (age < ADULT_AGE)
        if child.college_annual > 0 and studying.any():
            save_until = max(save_until, int(studying.argmax()))
    paid = np.flatnonzero(college > 0)
    return Family(upbringing, college, under_17, dependents, minors, save_until,
                  close_at=int(paid[-1]) + 1 if len(paid) else 0)


def family_maximum(pia: float, tables: TaxTables) -> float:
    """Most a family is paid each month on one worker's record (42 USC 403(a))."""
    b1, b2, b3 = tables.family_max_bend_points
    return (1.50 * min(pia, b1) + 2.72 * max(min(pia, b2) - b1, 0.0)
            + 1.34 * max(min(pia, b3) - b2, 0.0) + 1.75 * max(pia - b3, 0.0))


def college_fund_at(scenario: Scenario, years: int) -> tuple[float, float]:
    """The college fund's expected balance and what was put in, `years` from now while
    still working, in dollars of that year deflated to today."""
    kids, fund = family(scenario), scenario.college_savings
    balance = fund.balance
    put_in = fund.contributed if fund.contributed is not None else balance
    market, inflation = scenario.market, 1.0 + scenario.inflation.mean
    for t in range(years):
        if t >= kids.close_at:
            return 0.0, 0.0
        if t < kids.save_until:
            balance += fund.annual_contribution
            put_in += fund.annual_contribution
        paid = min(kids.college[t], balance)
        put_in *= 1.0 - paid / balance if balance > 0 else 0.0
        balance -= paid
        stocks = kids.college_stocks(t)
        balance *= 1.0 + stocks * market.stocks.real_cagr + (1 - stocks) * market.bonds.real_cagr
        put_in /= inflation  # what was paid in does not grow
    return balance, put_in
