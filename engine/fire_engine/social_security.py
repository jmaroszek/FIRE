"""Estimate the Social Security PIA (monthly benefit at full retirement age)
from a planned covered-earnings history.

SSA computes your Primary Insurance Amount from your 35 highest years of
Social-Security-covered earnings: average them into the AIME (Average Indexed
Monthly Earnings), then apply a progressive bend-point formula. An ssa.gov
projection assumes you keep earning until FRA — so for someone retiring early
it overstates the benefit, because the real record has many $0 years once the
paycheck stops. This module instead builds the record from the *plan's* earnings
(salary path + Social-Security-covered side income + any recorded/prior years),
so those zero years are counted. That zero-fill is the dominant correction for
an early retiree.

Everything is in today's dollars. We approximate SSA's wage indexing by
assuming the national Average Wage Index grows with inflation, which lets a
today's-$ earnings record map directly onto today's-$ bend points and the
taxable maximum. This is slightly conservative if real wages rise faster than
prices. Each record is one person's; household.py adds spousal and survivor
benefits. Non-covered pensions are out of scope. See
docs/ASSUMPTIONS.md.
"""
from __future__ import annotations

from .scenario import Scenario, SocialSecurity
from .taxes import TaxTables, load_tax_tables

# The taxable maximum and bend points come from the plan year's tax table
# (data/tax_data.json), so they refresh together with the brackets, as does the
# amount of earnings that buys one work credit.
SS_AIME_YEARS = 35                    # number of highest-earning years averaged
SS_CREDITS_REQUIRED = 40              # credits needed for a retirement benefit
SS_MAX_CREDITS_PER_YEAR = 4


def pia_from_aime(aime: float, tables: TaxTables | None = None) -> float:
    """Monthly PIA (today's $) from the AIME via the 90/32/15 bend-point formula."""
    b1, b2 = (tables or load_tax_tables()).ss_bend_points
    pia = 0.90 * min(aime, b1)
    if aime > b1:
        pia += 0.32 * (min(aime, b2) - b1)
    if aime > b2:
        pia += 0.15 * (aime - b2)
    return pia


def _averaging_years(died_at: int | None) -> int:
    """How many years the average covers: 35, or for a death before 62 the years from
    22 to the one before it, less five (20 CFR 404.211)."""
    if died_at is None or died_at >= 62:
        return SS_AIME_YEARS
    return max(died_at - 22 - 5, 2)


def _credits_required(died_at: int | None) -> int:
    """40, or for a death before 62 one for each year after 21, never fewer than six."""
    if died_at is None or died_at >= 62:
        return SS_CREDITS_REQUIRED
    return max(died_at - 22, 6)


def aime_from_earnings(earnings_by_age: dict[int, float],
                       tables: TaxTables | None = None, died_at: int | None = None) -> float:
    """AIME (today's $) = the SS_AIME_YEARS highest annual earnings (each capped
    at the taxable maximum) summed and spread over that many years of months.
    Fewer than SS_AIME_YEARS working years means the average is divided by the
    full window anyway — the zero-fill that pulls an early retiree's benefit down.
    """
    taxable_max = (tables or load_tax_tables()).ss_wage_base
    capped = sorted(
        (min(e, taxable_max) for e in earnings_by_age.values() if e > 0),
        reverse=True,
    )
    years = _averaging_years(died_at)
    return sum(capped[:years]) / (years * 12)


def work_credits(earnings_by_age: dict[int, float],
                 tables: TaxTables | None = None) -> int:
    """Lifetime Social Security credits: one per quarter-of-coverage amount
    earned, at most four a year."""
    per_credit = (tables or load_tax_tables()).ss_quarter_of_coverage
    return sum(min(int(e // per_credit), SS_MAX_CREDITS_PER_YEAR)
               for e in earnings_by_age.values() if e > 0)


def estimate_monthly_at_fra(earnings_by_age: dict[int, float],
                            tables: TaxTables | None = None,
                            died_at: int | None = None) -> float:
    """PIA (today's $/month at FRA) straight from an earnings record. Zero for a
    record short of 40 credits (about ten working years), which earns no benefit.
    `died_at` gives the figure a survivor is paid on, which an early death judges
    over fewer years."""
    if work_credits(earnings_by_age, tables) < _credits_required(died_at):
        return 0.0
    return pia_from_aime(aime_from_earnings(earnings_by_age, tables, died_at), tables)


def covered_earnings_by_age(
    scenario: Scenario, primary_salary_real: list[float]
) -> dict[int, float]:
    """Today's-$ Social-Security-covered earnings per age, layering three sources
    (highest priority wins):

      1. recorded earnings  — actuals the user logged (e.g. from snapshots),
         already in today's $; override everything for their age.
      2. prior history      — a flat `prior_avg_earnings` filling the years from
         `work_start_age` up to the plan's start age that aren't already recorded.
      3. modeled wages      — the plan's primary salary path (`primary_salary_real`,
         which the engine already zeroes at retirement) plus any income streams
         flagged `ss_covered`, for the simulated years.

    `primary_salary_real` is the per-sim-year real salary from the engine's
    precomputed regimes, so salary regime-events (raises, barista FIRE) are
    already reflected.
    """
    start_age = scenario.start_age
    ss = scenario.social_security
    earnings: dict[int, float] = {}

    # 3a. modeled primary salary (already zero once retired)
    for t, sal in enumerate(primary_salary_real):
        if sal > 0:
            age = start_age + t
            earnings[age] = earnings.get(age, 0.0) + sal

    # 3b. Social-Security-covered secondary income streams (own wages / self-
    # employment). Side income can run past retirement (barista FIRE) and still
    # earns covered credits, so it is counted wherever the stream is active.
    mean_infl = scenario.inflation.mean
    for stream in scenario.income_streams:
        if not getattr(stream, "ss_covered", False):
            continue
        g = stream.effective_real_growth(mean_infl)
        s_age = stream.start_age if stream.start_age is not None else start_age
        e_age = stream.end_age if stream.end_age is not None else scenario.profile.horizon_age
        # The amount is today's, so a stream that is already running grows from today;
        # what it paid before is part of prior history.
        first = max(s_age, start_age)
        for age in range(first, e_age + 1):
            val = stream.annual * (1 + g) ** (age - first)
            earnings[age] = earnings.get(age, 0.0) + val

    return _with_history(ss, start_age, earnings)


def _with_history(ss: SocialSecurity, start_age: int,
                  earnings: dict[int, float]) -> dict[int, float]:
    # 2. prior history fills only the years it doesn't already know about
    if ss.work_start_age is not None and ss.prior_avg_earnings > 0:
        for age in range(ss.work_start_age, start_age):
            earnings.setdefault(age, ss.prior_avg_earnings)

    # 1. recorded actuals override their age outright
    for age, val in ss.recorded_earnings.items():
        earnings[int(age)] = val

    return earnings


def earnings_record(ss: SocialSecurity, start_age: int, pay: list[float]) -> dict[int, float]:
    """Covered earnings by age for someone whose only pay in the plan is `pay`, one
    amount a year from `start_age`."""
    return _with_history(
        ss, start_age, {start_age + t: p for t, p in enumerate(pay) if p > 0})


def estimate_pia(scenario: Scenario, primary_salary_real: list[float]) -> float:
    """End-to-end estimate of `monthly_at_fra` (today's $) for a scenario."""
    return estimate_monthly_at_fra(
        covered_earnings_by_age(scenario, primary_salary_real),
        load_tax_tables(scenario.tables_year))
