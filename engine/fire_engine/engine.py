"""The simulation engine: one vectorized annual loop over all Monte Carlo paths.

Order of operations within each simulated year (documented in docs/DESIGN.md):
  1. resolve the active regime (salary, match, allocation) from events
  2. RMD (age >= 75) is forced out of traditional accounts first
  3. HSA pays its share of medical expenses
  4. fixed-point iteration (taxes <-> contributions <-> withdrawals <-> conversions):
       income -> FICA/federal/state tax -> free cash flow ->
       positive: contribution waterfall / negative: withdrawal policy ->
       Roth conversions to the bracket target -> repeat
  5. apply the converged plan (contributions, withdrawals, conversions, events)
  6. end-of-year growth at each pool's allocation-blended return; record state

All user inputs are in today's (start-year) dollars; brackets, limits, and
flows scale with each path's simulated cumulative inflation.
"""

from __future__ import annotations

import copy
import json
from collections.abc import Callable
from dataclasses import dataclass, fields, replace
from functools import lru_cache
from pathlib import Path
from typing import get_args

import numpy as np

from . import taxes as taxmod
from .accounts import (
    Access,
    PortfolioState,
    apply_plan,
)
from .constants import (
    LADDER_DEFAULT_END_AGE,
    PENALTY_FREE_AGE,
    SENIOR_DEDUCTION_AGE,
    rmd_start_age,
)
from .family import family
from .contributions import contribution_limits, couple_limits, hsa_base_limit
from .health_costs import irmaa_surcharge
from .household import Household, household, social_security
from .sampling import MarketPaths, sample_paths
from .scenario import (
    AccountType,
    EventKind,
    ExpenseStream,
    IRMAABracket,
    ROTH_TYPES,
    Scenario,
    TaxRegimeShock,
    WaterfallStep,
    WithdrawalSource,
    validate_invariants,
)
from .year_solver import YearInputs, YearRules, solve_year

DATA_DIR = Path(__file__).parent / "data"

_rmd_cache: dict[int, float] | None = None


def load_rmd_divisors() -> dict[int, float]:
    global _rmd_cache
    if _rmd_cache is None:
        raw = json.loads((DATA_DIR / "rmd_table.json").read_text())["divisors"]
        _rmd_cache = {int(k): v for k, v in raw.items()}
    return _rmd_cache


@lru_cache(maxsize=None)
def _single_life_table() -> dict[int, float]:
    raw = json.loads((DATA_DIR / "single_life_table.json").read_text())["factors"]
    return {int(age): factor for age, factor in raw.items()}


def sepp_payment_rate(age: int, rate: float) -> float:
    """Level yearly 72(t) payment per dollar of balance when payments start at
    `age`: the balance amortized over the IRS single-life expectancy."""
    table = _single_life_table()
    years = table[min(max(age, min(table)), max(table))]
    return rate / (1.0 - (1.0 + rate) ** -years) if rate > 0 else 1.0 / years


INVESTED_POOLS = ("taxable", "trad", "roth", "hsa")


@dataclass
class YearRegime:
    salary_real: float
    match_pct: float
    weights: tuple[float, float, float]  # global stocks, bonds, cash
    bonus_real: float = 0.0  # annual bonus (today's $), zeroed once retired
    # Asset location: per-pool (stocks, bonds, cash) weights. Pools without an
    # explicit override carry the global `weights`, so with no pool_allocations
    # configured every entry equals `weights` (pre-asset-location behavior).
    pool_weights: dict[str, tuple[float, float, float]] | None = None

    def weights_for(self, pool: str) -> tuple[float, float, float]:
        return self.pool_weights[pool] if self.pool_weights else self.weights


def _liability_schedule(scenario: Scenario, T: int) -> tuple[np.ndarray, np.ndarray]:
    """Deterministic nominal amortization of all liabilities.

    Returns (payments (T,), outstanding balance (T+1,)). Loans are nominal
    contracts: payments are fixed dollars, identical across paths.
    """
    payments = np.zeros(T)
    balance = np.zeros(T + 1)
    start_age = scenario.start_age
    for liab in scenario.liabilities:
        # future loans begin amortizing at start_age; present-day debt at t=0
        t_start = max(liab.start_age - start_age, 0) if liab.start_age is not None else 0
        if t_start > T:
            continue
        bal = max(liab.balance, 0.0)
        balance[t_start] += bal
        for t in range(t_start, T):
            if bal <= 1e-9:
                break
            bal *= 1.0 + liab.interest_rate
            pay = min(liab.annual_payment, bal)
            payments[t] += pay
            bal -= pay
            balance[t + 1] += bal
    return payments, balance


def _annual_payment(principal: float, rate: float, n_years: int) -> float:
    """Level annual mortgage payment that amortizes `principal` over `n_years`."""
    if principal <= 0.0 or n_years <= 0:
        return 0.0
    if rate <= 1e-12:
        return principal / n_years
    return principal * rate / (1.0 - (1.0 + rate) ** (-n_years))


@dataclass
class HousingSchedule:
    """Deterministic home lifecycle: a nominal contract like a liability.

    All arrays are off the mean-inflation path (identical across paths). Effects
    are timed so the home asset, the mortgage balance, and the down-payment cash
    outflow all land at the SAME net-worth boundary — no spurious step at purchase.
    The down payment is a forced withdrawal in year `purchase_t` (it lands at the
    next boundary, where the home and mortgage first appear); ownership costs and
    payments begin the following year. See the frontend `xValues` for why the
    home appears at boundary `purchase_t + 1` (plotted at the purchase age).
    A home already owned has purchase_t = -1, so it is there from the first boundary.
    """

    home_value: np.ndarray         # (T+1,) nominal; 0 when not owned
    mortgage_balance: np.ndarray   # (T+1,) nominal; 0 when not owned
    payment: np.ndarray            # (T,) nominal P&I each year (rides liab_payments)
    interest: np.ndarray           # (T,) nominal interest paid that is deductible
    property_tax: np.ndarray       # (T,) nominal property tax (deterministic; itemization)
    down_outflow: float            # nominal cash out at purchase (down + closing + points)
    purchase_t: int                # sim-year index of the down-payment outflow
    down_account: AccountType | None  # None = drawn via the withdrawal policy
    sale_t: int | None             # sim-year index of the sale windfall, or None
    sale_proceeds: float           # nominal net proceeds deposited at sale
    sale_account: AccountType


def _housing_schedule(scenario: Scenario, T: int) -> "HousingSchedule | None":
    """Derive the whole home from `scenario.housing` (None when disabled).

    Sizes the nominal mortgage from the today's-$ inputs off the mean-inflation
    path, so the inputs and the loan can never drift; amortizes annually (fixed
    or a single ARM reset); and, for a sale, computes net proceeds after payoff,
    selling costs, and the gain above the §121 primary-residence exclusion.
    """
    h = scenario.housing
    if not h.enabled:
        return None
    start_age = scenario.start_age
    pt = -1 if h.owned else max(h.purchase_age - start_age, 0)  # down-payment year
    if pt >= T:
        return None                               # purchase at/after the horizon
    own0 = pt + 1                                  # boundary ownership begins (purchase age)

    mean = scenario.inflation.mean
    g = (1.0 + mean) * (1.0 + h.appreciation_real) - 1.0  # nominal home appreciation

    # optional sale: proceeds land at boundary sale_t+1; held through boundary sale_t
    sale_t: int | None = None
    if h.sale_age is not None:
        s = h.sale_age - start_age
        if own0 <= s <= T:
            sale_t = s
    last = sale_t if sale_t is not None else T     # last boundary the home is held

    home_value = np.zeros(T + 1)
    mortgage_balance = np.zeros(T + 1)
    payment = np.zeros(T)
    interest = np.zeros(T)
    property_tax = np.zeros(T)

    # nominal price = the home's value at the purchase age (boundary own0)
    price = h.home_price * (1.0 + g) ** max(pt, 0)
    loan0 = (1.0 - h.down_payment_pct) * price
    down_outflow = (h.down_payment_pct + h.closing_costs_pct) * price + h.points * loan0
    paid_for_it = price
    if h.owned:
        loan0, down_outflow = h.owned_balance, 0.0
        paid_for_it = h.owned_purchase_price or price

    for t in range(own0, last + 1):
        home_value[t] = price * (1.0 + g) ** (t - own0)

    # annual amortization; loan originates at boundary own0, first payment year own0
    bal = loan0
    rate = h.mortgage_rate
    pay = h.owned_payment if h.owned else _annual_payment(loan0, rate, h.loan_term_years)
    for t in range(own0, last + 1):
        mortgage_balance[t] = bal
        if t >= T:
            break                                  # boundary T has no year to process
        if sale_t is not None and t == sale_t:
            break                                  # sale year: paid off via proceeds, no carry
        if h.loan_type == "arm" and not h.owned and (t - own0) == h.arm_fixed_years and bal > 1e-9:
            rate = h.arm_reset_rate
            pay = _annual_payment(bal, rate, max(h.loan_term_years - h.arm_fixed_years, 1))
        if bal > 1e-9:
            intr = bal * rate
            principal = min(pay - intr, bal)
            # only the interest on the first $750k of home debt is deductible
            interest[t] = intr * min(1.0, taxmod.MORTGAGE_INTEREST_DEBT_LIMIT / bal)
            payment[t] = intr + principal
            bal = bal - principal
        property_tax[t] = h.property_tax_rate * home_value[t]  # year-t deductible (itemization)

    sale_proceeds = 0.0
    if sale_t is not None:
        value = home_value[sale_t]
        payoff = mortgage_balance[sale_t]
        costs = h.selling_costs_pct * value
        gain = max(value - paid_for_it - costs, 0.0)
        # the exclusion is a flat amount in the law, so inflation erodes it
        exclusion = h.cap_gains_exclusion
        if household(scenario, scenario.retirement_age).joint(sale_t):
            exclusion *= 2  # each spouse has one
        cap_tax = h.cap_gains_rate * max(gain - exclusion, 0.0)
        sale_proceeds = max(value - payoff - costs - cap_tax, 0.0)

    return HousingSchedule(
        home_value=home_value, mortgage_balance=mortgage_balance, payment=payment,
        interest=interest, property_tax=property_tax, down_outflow=down_outflow,
        purchase_t=pt, down_account=h.down_payment_account, sale_t=sale_t,
        sale_proceeds=sale_proceeds, sale_account=h.sale_proceeds_account,
    )


def _expand_housing_streams(scenario: Scenario) -> Scenario:
    """A copy of `scenario` with the home's carrying costs appended as essential
    expense streams (no-op when housing is disabled). Property tax and maintenance
    scale with the home's real appreciation; insurance is flat real. Costs run from
    the year after purchase (when payments begin) through the last owned year.
    """
    h = scenario.housing
    if not h.enabled:
        return scenario
    start_age = scenario.start_age
    pt = -1 if h.owned else max(h.purchase_age - start_age, 0)
    own_age = start_age + pt + 1                    # carrying costs begin with payments
    last_age = (h.sale_age - 1 if h.sale_age is not None and h.sale_age - start_age > pt + 1
                else scenario.profile.horizon_age)
    if own_age > last_age:
        return scenario
    extra = h.appreciation_real                     # carrying costs track real appreciation
    new = [
        ExpenseStream(name="Property Tax", annual=h.property_tax_rate * h.home_price,
                      start_age=own_age, end_age=last_age, extra_inflation=extra,
                      essential=True),
        ExpenseStream(name="Home Insurance", annual=h.insurance_annual,
                      start_age=own_age, end_age=last_age, essential=True),
        ExpenseStream(name="Home Maintenance", annual=h.maintenance_pct * h.home_price,
                      start_age=own_age, end_age=last_age, extra_inflation=extra,
                      essential=True),
    ]
    # PMI: a flat nominal cost when the down payment is under 20%, ending once the
    # loan amortizes to 78% of the original value (HPA auto-termination). The cutoff
    # is timed off the initial rate — a documented approximation for ARMs.
    if not h.owned and h.down_payment_pct < 0.20 and h.pmi_rate > 0:
        mean = scenario.inflation.mean
        g = (1.0 + mean) * (1.0 + h.appreciation_real) - 1.0
        price = h.home_price * (1.0 + g) ** pt
        loan0 = (1.0 - h.down_payment_pct) * price
        pay = _annual_payment(loan0, h.mortgage_rate, h.loan_term_years)
        bal, yrs = loan0, 0
        while bal > 0.78 * price and yrs < h.loan_term_years:
            bal = bal * (1.0 + h.mortgage_rate) - min(pay, bal * (1.0 + h.mortgage_rate))
            yrs += 1
        pmi_end = min(own_age + max(yrs - 1, 0), last_age)
        new.append(ExpenseStream(name="PMI", annual=h.pmi_rate * loan0, start_age=own_age,
                                 end_age=pmi_end, inflates=False, essential=True))
    return scenario.model_copy(update={"expense_streams": list(scenario.expense_streams) + new})


@dataclass
class SimResult:
    scenario: Scenario
    ages: np.ndarray  # (T,) age during each sim year
    years: np.ndarray  # (T,) calendar years
    cum_inflation: np.ndarray  # (P, T+1)
    net_worth: np.ndarray  # (P, T+1) nominal, [:,0] = initial
    pools: dict[str, np.ndarray]  # name -> (P, T+1) nominal
    fail: np.ndarray  # (P, T) bool
    taxes_paid: np.ndarray  # (P, T) nominal
    spending_mult: np.ndarray  # (P, T) guardrail multiplier on discretionary spend
    conversions: np.ndarray  # (P, T) nominal Roth conversions
    accessible: dict[str, np.ndarray]  # source -> (P, T) nominal, end of year
    ss_income: np.ndarray  # (P, T) nominal
    expenses: np.ndarray  # (P, T) nominal total expenses
    contributions: np.ndarray  # (P, T) nominal total contributions
    contrib_pools: dict[str, np.ndarray] | None = None  # destination -> (P, T) nominal
    liability_balance: np.ndarray | None = None  # (T+1,) nominal outstanding debt
    # Housing overlay (deterministic, off the mean-inflation path; None when housing
    # is disabled). The home is an asset reported alongside net worth but kept OUT
    # of the spendable pool. home_mortgage_balance is already inside liability_balance.
    home_value: np.ndarray | None = None  # (T+1,) nominal home value
    home_mortgage_balance: np.ndarray | None = None  # (T+1,) nominal outstanding mortgage
    conversion_marginal_rate: np.ndarray | None = None  # (P, T) marginal tax on next conversion $
    conversion_tax: np.ndarray | None = None  # (P, T) nominal tax attributable to the year's Roth
    # conversion (year's income tax minus its no-conversion counterfactual) — the added tax the
    # conversion creates, separate from tax owed anyway. Lets the ladder show a clean self-fund line.
    effective_rate: np.ndarray | None = None  # (P, T) avg fed+state income tax / taxable income
    # (the much-lower companion to the marginal rate — what you actually pay on average)
    rmds: np.ndarray | None = None  # (P, T) nominal required minimum distributions
    port_return: np.ndarray | None = None  # (P, T) nominal blended portfolio return that year
    # (allocation-weighted stock/bond/cash). Deflate with cum_inflation for real returns.
    aca_subsidy: np.ndarray | None = None  # (P, T) nominal ACA premium subsidy received
    net_health_cost: np.ndarray | None = None  # (P, T) nominal net ACA premium + IRMAA surcharge
    shortfall: np.ndarray | None = None  # (P, T) nominal unfunded spending need each year
    # (>1.0 is what trips `fail`); deflate with cum_inflation to size depth-of-ruin.
    withdrawals: dict[str, np.ndarray] | None = None  # source -> (P, T) nominal amount drawn
    rebalance_gains: np.ndarray | None = None  # (P, T) nominal LTCG realized by shifting the
    # brokerage pool's asset mix (glidepath steps, asset-location changes) — the tax cost of
    # de-risking in taxable, absent before schema v10's per-pool allocation support.
    penalty_paid: np.ndarray | None = None  # (P, T) nominal 10% early-withdrawal penalty paid
    # (trad tapped before the penalty-free age). In retirement it counts as a failure
    # (see the fail predicate below), so it never hides inside "success".
    spending_need: np.ndarray | None = None  # (P, T) nominal gross withdrawal need each year
    # (the negative cash flow withdrawals must cover, taxes included) — sizes the bridge demand.
    gross_income: np.ndarray | None = None  # (P, T) nominal gross income (effective-rate denominator)
    wages: np.ndarray | None = None  # (P, T) nominal active work income (salary + secondary streams)
    legacy_met: np.ndarray | None = None  # (P,) bool: ended with >= the legacy floor (real)
    magi: np.ndarray | None = None  # (P, T) nominal AGI-style income (what IRMAA reads later)
    # PIA (monthly benefit at FRA, today's $) estimated from the plan's covered
    # earnings — what the UI shows for the "estimate from my income" mode.
    ss_estimated_monthly_at_fra: float = 0.0
    partner_ss_estimated_monthly_at_fra: float = 0.0
    # The 529 plan, kept out of net worth because only college can use it. None without one.
    college_fund: np.ndarray | None = None  # (P, T+1) nominal
    college_unfunded: np.ndarray | None = None  # (P, T) nominal college costs it did not cover

    @property
    def failed(self) -> np.ndarray:
        """Which paths failed, shape (P,)."""
        # A path succeeds if it never ran short mid-stream AND left at least the
        # legacy floor (legacy_met is all-True when legacy_target is 0, so this
        # reduces to the original definition).
        failed = self.fail.any(axis=1)
        if self.legacy_met is not None:
            failed = failed | ~self.legacy_met
        return failed

    @property
    def success_rate(self) -> float:
        return float(1.0 - self.failed.mean())


def _precompute_regimes(scenario: Scenario, retirement_age: int) -> list[YearRegime]:
    T = scenario.n_years
    start_age = scenario.start_age
    regime_events: dict[int, list] = {}
    for ev in scenario.events:
        if ev.kind is EventKind.regime_change and ev.overrides is not None:
            t = scenario.event_year_index(ev)
            if 0 <= t < T:
                regime_events.setdefault(t, []).append(ev.overrides)

    out: list[YearRegime] = []
    mean_infl = scenario.inflation.mean

    def to_real(g: float) -> float:
        # growth inputs are nominal by default; convert at expected inflation
        if scenario.income.growth_mode == "nominal":
            return (1 + g) / (1 + mean_infl) - 1
        return g

    salary = scenario.income.gross_salary
    bonus = scenario.income.bonus
    growth = scenario.income.effective_real_growth(mean_infl)
    match = scenario.income.employer_match_pct
    alloc = scenario.allocation
    # Age-based allocation glidepath: the base allocation re-asserts to each
    # segment's mix from its start_age onward. Empty (the default) -> the static
    # `alloc` for every year, identical to pre-glide behavior. Explicit
    # allocation regime-events still override within their year (applied below).
    alloc_segs = sorted(scenario.allocation_schedule, key=lambda s: s.start_age)
    seg_idx = 0
    # Asset location: the active per-pool overrides, age-keyed like the
    # glidepath. Each segment replaces the base wholesale; a pool left None
    # follows the global `alloc` (including glidepath and event overrides).
    active_pools = scenario.pool_allocations
    pool_segs = sorted(scenario.pool_allocation_schedule, key=lambda s: s.start_age)
    pool_idx = 0
    segment_start = 0

    for t in range(T):
        age = start_age + t
        while seg_idx < len(alloc_segs) and alloc_segs[seg_idx].start_age <= age:
            alloc = alloc_segs[seg_idx].allocation
            seg_idx += 1
        while pool_idx < len(pool_segs) and pool_segs[pool_idx].start_age <= age:
            active_pools = pool_segs[pool_idx].pools
            pool_idx += 1
        if t in regime_events:
            # salary compounds up to the event, then the overrides take effect.
            # the bonus rides the same raise, compounding up to the event too.
            salary = salary * (1 + growth) ** (t - segment_start)
            bonus = bonus * (1 + growth) ** (t - segment_start)
            segment_start = t
            for ov in regime_events[t]:
                if ov.gross_salary is not None:
                    salary = ov.gross_salary
                if ov.salary_real_growth is not None:
                    growth = to_real(ov.salary_real_growth)
                if ov.employer_match_pct is not None:
                    match = ov.employer_match_pct
                if ov.allocation is not None:
                    alloc = ov.allocation
        salary_t = salary * (1 + growth) ** (t - segment_start)
        bonus_t = bonus * (1 + growth) ** (t - segment_start)
        # salary and bonus are working-years compensation: both always stop at
        # retirement. New Salary events model raises while working; income after
        # retirement (barista FIRE, consulting, rentals) belongs in
        # income_streams. This keeps the retirement-age sweep honest — a salary
        # event dated after a candidate retirement age simply never fires,
        # instead of counting as a lifelong return to work.
        if age >= retirement_age:
            salary_t = 0.0
            bonus_t = 0.0
        global_w = (alloc.stocks, alloc.bonds, alloc.cash)
        pool_w = {}
        for pool in INVESTED_POOLS:
            ov = getattr(active_pools, pool)
            pool_w[pool] = (ov.stocks, ov.bonds, ov.cash) if ov is not None else global_w
        out.append(YearRegime(salary_real=salary_t, bonus_real=bonus_t, match_pct=match,
                              weights=global_w, pool_weights=pool_w))
    return out


def _expenses_for_year(scenario: Scenario, t: int, age: int, cum_infl: np.ndarray,
                       widowed: bool = False, home_streams: int = 0) -> tuple[np.ndarray, ...]:
    """(essential, discretionary, essential_medical, discretionary_medical),
    each (P,) nominal. Discretionary streams are subject to guardrail cuts.

    General expense_streams may still flag is_medical (deprecated fallback);
    dedicated medical_streams are always essential medical and HSA-eligible.

    One survivor of a couple spends less: a set share of the general budget and half of
    the medical one. The last `home_streams` streams are the costs of running the home,
    which do not change."""
    living = scenario.partner.survivor_spending if widowed else 1.0
    living *= scenario.price_level_at(age)
    medical = 0.5 if widowed else 1.0
    shared = len(scenario.expense_streams) - home_streams
    ess = np.zeros_like(cum_infl)
    disc = np.zeros_like(cum_infl)
    ess_med = np.zeros_like(cum_infl)
    disc_med = np.zeros_like(cum_infl)
    for i, s in enumerate(scenario.expense_streams):
        if s.start_age is not None and age < s.start_age:
            continue
        if s.end_age is not None and age > s.end_age:
            continue
        amount = s.annual * (1 + s.extra_inflation) ** t
        if i < shared:
            amount *= medical if s.is_medical else living
        nominal = amount * cum_infl if s.inflates else np.full_like(cum_infl, amount)
        if s.essential:
            ess = ess + nominal
            if s.is_medical:
                ess_med = ess_med + nominal
        else:
            disc = disc + nominal
            if s.is_medical:
                disc_med = disc_med + nominal
    for s in scenario.medical_streams:
        if s.start_age is not None and age < s.start_age:
            continue
        if s.end_age is not None and age > s.end_age:
            continue
        amount = s.annual * (1 + s.extra_inflation) ** t * medical
        nominal = amount * cum_infl if s.inflates else np.full_like(cum_infl, amount)
        ess = ess + nominal
        ess_med = ess_med + nominal
    # Long-term / end-of-life care: an essential, HSA-eligible medical expense
    # over [onset_age, onset_age + duration - 1], healthcare-inflating like the
    # medical streams above.
    ltc = scenario.ltc
    if (ltc.enabled and ltc.annual_cost > 0 and ltc.duration_years > 0
            and ltc.onset_age <= age <= ltc.onset_age + ltc.duration_years - 1):
        amount = ltc.annual_cost * (1 + ltc.extra_inflation) ** t
        nominal = amount * cum_infl
        ess = ess + nominal
        ess_med = ess_med + nominal
    return ess, disc, ess_med, disc_med


def _secondary_income_schedule(scenario: Scenario, mean_infl: float
                               ) -> list[list[tuple[float, float, bool]]]:
    """Per simulation year, the list of (real_value, vol, earned) for each secondary
    income stream active that year. Real values compound from the stream's start
    at its own growth; nominal conversion and per-path volatility are applied in
    the loop. Empty inner lists (the default, no streams) reproduce single-salary
    behavior exactly."""
    T = scenario.n_years
    start_age = scenario.start_age
    by_year: list[list[tuple[float, float, bool]]] = [[] for _ in range(T)]
    for stream in scenario.income_streams:
        g = stream.effective_real_growth(mean_infl)
        s_age = stream.start_age if stream.start_age is not None else start_age
        e_age = stream.end_age if stream.end_age is not None else scenario.profile.horizon_age
        t_start = max(s_age - start_age, 0)
        for t in range(T):
            age = start_age + t
            if s_age <= age <= e_age:
                real_val = stream.annual * (1 + g) ** max(t - t_start, 0)
                by_year[t].append((real_val, stream.vol, stream.ss_covered))
    return by_year


def _waterfall_for_years(scenario: Scenario, T: int) -> list[list[WaterfallStep]]:
    """The active contribution waterfall per simulation year. The base
    `scenario.waterfall` applies until the first scheduled segment's start_age,
    then each segment overrides from its start_age onward. Empty schedule (the
    default) -> the base waterfall every year, unchanged."""
    start_age = scenario.start_age
    segments = sorted(scenario.waterfall_schedule, key=lambda s: s.start_age)
    by_year: list[list[WaterfallStep]] = []
    for t in range(T):
        age = start_age + t
        steps = scenario.waterfall
        for seg in segments:
            if seg.start_age <= age:
                steps = seg.steps
            else:
                break
        by_year.append(steps)
    return by_year


def _vpw_rate(years_left: int, real_return: float) -> float:
    """Share of the balance to spend this year so a constant real spend, taken at
    the start of each of `years_left` years, exhausts it: an annuity-due payout.
    The last year spends everything (rate 1.0), never more."""
    n = max(years_left, 1)
    if real_return <= 0:
        return 1.0 / n
    return real_return / ((1.0 - (1.0 + real_return) ** -n) * (1.0 + real_return))


def _partner_share(partners: np.ndarray, total: np.ndarray) -> np.ndarray:
    return np.divide(partners, total, out=np.zeros_like(total), where=total > 0)


def _access(scenario: Scenario, home: Household, t: int, age: int,
            retirement_age: int) -> Access:
    """Whose retirement money is free of the penalty in year `t`, by each person's age."""
    policy = scenario.withdrawal_policy
    yours = Access.at_age(age, policy.traditional_open(age, retirement_age, PENALTY_FREE_AGE))
    if not home.couple:
        return yours
    theirs = int(home.partner_ages[t])
    stops = scenario.partner.retirement_age
    if stops is None:  # the same year as the main person
        stops = theirs + retirement_age - age
    partners = Access.at_age(theirs, policy.traditional_open(theirs, stops, PENALTY_FREE_AGE))
    if home.widowed(t):  # everything belongs to the survivor
        yours = partners = partners if home.partner_alive[t] else yours
    return Access(yours.your_trad, partners.your_trad, yours.your_roth, partners.your_roth,
                  yours.hsa)


# Called at the start of every run. The app server sets this in its worker processes so
# a long analysis can stop, by raising, once nobody is waiting for it.
before_run: Callable[[], None] | None = None


class SharedWorkingYears:
    """Working years that several retirement ages have in common.

    Runs that differ only in retirement age are identical until the younger one
    retires. Pass one instance to `run` for each age, oldest first: the first run
    records its state at every year, and later runs start from there.
    """

    def __init__(self) -> None:
        self.recording = True
        self.states: dict[int, PortfolioState] = {}
        self.result: SimResult | None = None

    def resume(self, t: int, into: SimResult) -> PortfolioState:
        """Copy the first `t` years of results and return the portfolio at year `t`."""
        years = len(into.ages)

        def copy_years(source, target) -> None:
            if isinstance(source, dict):
                for key, values in source.items():
                    copy_years(values, target.setdefault(key, np.zeros(values.shape, order="F")))
            elif isinstance(source, np.ndarray) and source.ndim == 2:
                # balances have one more column (the opening balance) than flows
                n = t + source.shape[1] - years
                target[:, :n] = source[:, :n]

        for f in fields(SimResult):
            if f.name != "cum_inflation":
                copy_years(getattr(self.result, f.name), getattr(into, f.name))
        return copy.deepcopy(self.states[t])


def run(
    scenario: Scenario,
    paths: MarketPaths | None = None,
    retirement_age: int | None = None,
    balance_scale: float = 1.0,
    spending_scale: float | np.ndarray = 1.0,
    spending_scale_from_age: int | None = None,
    tax_regime: TaxRegimeShock | None = None,
    deterministic: bool = False,
    shared: SharedWorkingYears | None = None,
    pay_shares: dict[int, float] | None = None,  # age -> share of normal pay earned
    pay_ends_at: int | None = None,  # your job, and cover through it, ends before retirement
) -> SimResult:
    if before_run is not None:
        before_run()
    errors = validate_invariants(scenario)
    if errors:
        raise ValueError("invalid scenario: " + "; ".join(errors))
    # A couple files jointly through the year of the first death, then the survivor alone.
    # A parent who files alone is a head of household while a child depends on them.
    tables_for = {status: taxmod.load_tax_tables(scenario.tables_year, status)
                  for status in get_args(taxmod.FilingStatus)}
    # TCJA-sunset / regime-shock tables: same structure, higher ordinary rates
    # and a smaller standard deduction, applied only from the sunset age forward.
    sunset_for = {
        status: replace(
            tables, ordinary_rates=tables.ordinary_rates * tax_regime.bracket_rate_mult,
            standard_deduction=tables.standard_deduction * tax_regime.std_deduction_mult)
        for status, tables in tables_for.items()} if tax_regime is not None else tables_for
    rmd_divisors = load_rmd_divisors()
    rmd_age = rmd_start_age(scenario.profile.birth_year)
    partner_rmd_age = rmd_start_age(scenario.partner.birth_year)
    retirement_age = retirement_age if retirement_age is not None else scenario.retirement_age
    scenario = scenario.retiring_at(retirement_age)

    if paths is None:
        paths = sample_paths(scenario, deterministic=deterministic)
    P, T = paths.n_paths, paths.n_years
    start_age = scenario.start_age
    state = PortfolioState(scenario, P, balance_scale=balance_scale)
    regimes = _precompute_regimes(scenario, retirement_age)
    planned_pay = [r.salary_real + r.bonus_real for r in regimes]  # before any job loss
    for lost_age, share in (pay_shares or {}).items():
        if 0 <= lost_age - start_age < T:
            regimes[lost_age - start_age].salary_real *= share
            regimes[lost_age - start_age].bonus_real *= share
    job_ends = retirement_age if pay_ends_at is None else min(pay_ends_at, retirement_age)
    for t in range(max(job_ends - start_age, 0), T):
        regimes[t].salary_real = regimes[t].bonus_real = 0.0
    home: Household = household(scenario, retirement_age)
    kids = family(scenario)
    for t in np.flatnonzero(~home.you_alive):
        regimes[t].salary_real = regimes[t].bonus_real = 0.0
    # secondary income streams (side hustles, rental, barista) layered on the
    # primary salary; empty list -> single-salary behavior, unchanged.
    secondary_income = _secondary_income_schedule(scenario, scenario.inflation.mean)
    income_z = paths.income_z
    # contribution waterfall per year (age-keyed overrides; empty schedule is a no-op)
    waterfall_by_year = _waterfall_for_years(scenario, T)

    # group one-time flow events by sim year; recurring_flow events fan out into
    # one bucket per occurrence (every interval_years through end_age), each
    # behaving like a one_time_flow of the same amount/account.
    onetime: dict[int, list] = {}
    for ev in scenario.events:
        if ev.kind is EventKind.one_time_flow:
            t = scenario.event_year_index(ev)
            if 0 <= t < T:
                onetime.setdefault(t, []).append(ev)
        elif ev.kind is EventKind.recurring_flow:
            interval = max(int(ev.interval_years or 1), 1)
            last_age = ev.end_age if ev.end_age is not None else scenario.profile.horizon_age
            t = scenario.event_year_index(ev)
            while t < T and start_age + t <= last_age:
                if t >= 0:
                    onetime.setdefault(t, []).append(ev)
                t += interval

    conv_rule = scenario.conversion_rule
    conv_start = conv_rule.start_age if conv_rule.start_age is not None else retirement_age
    conv_end = conv_rule.end_age if conv_rule.end_age is not None else LADDER_DEFAULT_END_AGE

    ss = scenario.social_security
    # Estimate the PIA from the plan's covered-earnings history (counts the
    # post-retirement $0 years an ssa.gov projection omits). Computed always so
    # the UI can show it alongside the manual figure; only *used* in estimated
    # mode. `regimes` already carries the real salary path with any overrides.
    benefits = social_security(
        scenario, home, [r.salary_real + r.bonus_real for r in regimes])
    ss_annual_real = benefits.total

    policy = scenario.withdrawal_policy
    div_yield = scenario.market.dividend_yield
    expense_ratio = scenario.market.expense_ratio
    aca = scenario.aca
    irmaa = scenario.irmaa

    def surcharge_brackets(joint: bool, people: int) -> list[IRMAABracket]:
        """Surcharge tiers for the household: each person on Medicare pays one."""
        custom = irmaa.brackets if not home.couple else None
        tiers = [(b.magi_threshold, b.annual_surcharge) for b in custom] if custom else (
            tables_for["joint" if joint else "single"].irmaa_tiers)
        return [IRMAABracket(magi_threshold=m, annual_surcharge=c * people) for m, c in tiers]

    liab_payments, liab_balance = _liability_schedule(scenario, T)

    # Housing: derive the mortgage (rides the liability channels — payment is an
    # essential expense, balance reduces net worth) and the appreciating home
    # asset (a separate overlay kept OUT of the spendable pool). The down payment
    # (forced outflow) and sale (windfall) are injected in-loop at their years.
    # Carrying-cost streams are expanded onto a working copy; the original scenario
    # is returned in the result so the round-trip stays clean.
    original_scenario = scenario
    home_streams = 0
    housing = _housing_schedule(scenario, T)
    if housing is not None:
        scenario = _expand_housing_streams(scenario)
        home_streams = len(scenario.expense_streams) - len(original_scenario.expense_streams)
        liab_payments = liab_payments + housing.payment
        liab_balance = liab_balance + housing.mortgage_balance
    housing_forced: dict[int, tuple] = {}
    housing_windfall: dict[int, tuple] = {}
    if housing is not None:
        if 0 <= housing.purchase_t < T and housing.down_outflow > 0:
            housing_forced[housing.purchase_t] = (housing.down_account, housing.down_outflow)
        if housing.sale_t is not None and 0 <= housing.sale_t < T and housing.sale_proceeds > 0:
            housing_windfall[housing.sale_t] = (housing.sale_account, housing.sale_proceeds)

    # result arrays, stored by year (Fortran order) because the loop and the summaries
    # both work a year at a time
    nw = np.zeros((P, T + 1), order="F")
    nw[:, 0] = state.total_net_worth() - liab_balance[0]
    pool_names = ("taxable", "trad", "roth", "hsa", "cash")
    pools = {n: np.zeros((P, T + 1), order="F") for n in pool_names}
    for n in pool_names:
        pools[n][:, 0] = getattr(state, n)
    fail = np.zeros((P, T), dtype=bool, order="F")
    taxes_paid = np.zeros((P, T), order="F")
    spending_mult_out = np.ones((P, T), order="F")
    conversions_out = np.zeros((P, T), order="F")
    conv_marginal_rate = np.zeros((P, T), order="F")
    conv_tax_out = np.zeros((P, T), order="F")
    effective_rate_out = np.zeros((P, T), order="F")
    rmds_out = np.zeros((P, T), order="F")
    contrib_pool_names = ("taxable", "trad", "roth", "hsa", "cash", "match")
    contrib_pools_out = {n: np.zeros((P, T), order="F") for n in contrib_pool_names}
    ss_out = np.zeros((P, T), order="F")
    expenses_out = np.zeros((P, T), order="F")
    contributions_out = np.zeros((P, T), order="F")
    port_return_out = np.zeros((P, T), order="F")
    aca_subsidy_out = np.zeros((P, T), order="F")
    net_health_cost_out = np.zeros((P, T), order="F")  # net ACA premium + IRMAA surcharge
    shortfall_out = np.zeros((P, T), order="F")  # nominal unfunded need each year (depth of ruin)
    penalty_out = np.zeros((P, T), order="F")  # nominal 10% early-withdrawal penalty paid each year
    rebal_out = np.zeros((P, T), order="F")  # nominal LTCG realized by taxable-pool rebalancing
    need_out = np.zeros((P, T), order="F")  # nominal gross withdrawal need each year (bridge demand)
    gross_income_out = np.zeros((P, T), order="F")  # nominal gross income (wages, SS, investment, withdrawals)
    wages_out = np.zeros((P, T), order="F")  # nominal active (work) income: primary salary + secondary streams
    withdrawals_out: dict[str, np.ndarray] = {}  # source -> (P, T) nominal amount drawn
    accessible_out: dict[str, np.ndarray] = {}

    college = state.college
    college_out = college_unfunded_out = None
    if college is not None:
        contrib_pools_out["college"] = np.zeros((P, T), order="F")
        college_out = np.zeros((P, T + 1), order="F")
        college_out[:, 0] = college.balance
        college_unfunded_out = np.zeros((P, T), order="F")

    zeros = np.zeros(P)
    # AGI-style MAGI (ordinary incl. taxable SS + LTCG) per year, recorded after
    # each year's fixed point converges — the base IRMAA reads two years later.
    magi_hist = np.zeros((P, T), order="F")

    # the loop below fills these arrays in place
    result = SimResult(
        scenario=original_scenario,
        ages=np.arange(start_age, start_age + T),
        years=np.arange(scenario.sim.start_year, scenario.sim.start_year + T),
        cum_inflation=paths.cum_inflation,
        net_worth=nw,
        pools=pools,
        fail=fail,
        taxes_paid=taxes_paid,
        spending_mult=spending_mult_out,
        conversions=conversions_out,
        accessible=accessible_out,
        ss_income=ss_out,
        expenses=expenses_out,
        contributions=contributions_out,
        contrib_pools=contrib_pools_out,
        liability_balance=liab_balance,
        home_value=(housing.home_value if housing is not None else None),
        home_mortgage_balance=(housing.mortgage_balance if housing is not None else None),
        conversion_marginal_rate=conv_marginal_rate,
        conversion_tax=conv_tax_out,
        effective_rate=effective_rate_out,
        rmds=rmds_out,
        port_return=port_return_out,
        aca_subsidy=aca_subsidy_out,
        net_health_cost=net_health_cost_out,
        shortfall=shortfall_out,
        withdrawals=withdrawals_out,
        rebalance_gains=rebal_out,
        penalty_paid=penalty_out,
        spending_need=need_out,
        gross_income=gross_income_out,
        wages=wages_out,
        magi=magi_hist,
        ss_estimated_monthly_at_fra=benefits.your_estimate,
        partner_ss_estimated_monthly_at_fra=benefits.partner_estimate,
        college_fund=college_out,
        college_unfunded=college_unfunded_out,
    )

    # guardrails: per-path discretionary spending multiplier and the initial
    # withdrawal rate recorded in the retirement year
    guard = scenario.guardrails
    strat = scenario.spending_strategy
    t_retire = max(retirement_age - start_age, 0)
    # 72(t) payments run for five years or until 59.5, whichever is later
    sepp_end = (max(t_retire + 5, PENALTY_FREE_AGE - start_age)
                if start_age + t_retire < PENALTY_FREE_AGE else 0)
    sepp_level: np.ndarray | None = None
    spend_mult = np.ones(P)
    w0: np.ndarray | None = None
    prev_disc_real: np.ndarray | None = None  # last year's realized discretionary (real $), for smoothing

    first_year = 0
    if shared is not None:
        # Estimated Social Security depends on when the paycheck stops, so runs
        # with different retirement ages stop agreeing once benefits start.
        last_shared = t_retire
        if ss.benefit_mode == "estimated":
            last_shared = min(last_shared, max(ss.claiming_age - start_age, 0))
        if home.couple and scenario.partner.retirement_age is None \
                and scenario.partner.social_security.benefit_mode == "estimated":
            claims = scenario.partner.social_security.claiming_age - int(home.partner_ages[0])
            last_shared = min(last_shared, max(claims, 0))
        if last_shared in shared.states:
            state = shared.resume(last_shared, result)
            college = state.college
            first_year = last_shared

    for t in range(first_year, T):
        if shared is not None and shared.recording and t <= t_retire:
            shared.states[t] = copy.deepcopy(state)
        age = start_age + t
        regime = regimes[t]
        infl = paths.cum_inflation[:, t]
        # post-sunset years pay tax under the reverted regime; pre-sunset under
        # today's law. Only ordinary rates + the standard deduction differ, so
        # using tables_eff for every tax call below is safe.
        joint, widowed = home.joint(t), home.widowed(t)
        dependents = kids.on_tax_return(t)
        status = home.filing_status(t, int(kids.dependents[t]))
        state_rate, state_taxes_ss = scenario.state_tax_at(age)
        tables = tables_for[status]
        tables_eff = sunset_for[status] if (tax_regime is not None and age >= tax_regime.sunset_age) else tables
        seniors = home.on_medicare(t, age, SENIOR_DEDUCTION_AGE)
        if seniors:
            tables_eff = replace(tables_eff, standard_deduction=(
                tables_eff.standard_deduction + seniors * tables.additional_deduction_65))
        state.season_conversions(t)
        portfolio_start = state.total_net_worth()
        if t == home.last_year_together + 1:
            # Half the brokerage was theirs, and its gains are wiped out at death.
            state.taxable_basis = state.taxable_basis + 0.5 * np.maximum(
                state.taxable - state.taxable_basis, 0.0)
        if widowed:
            state.leave_everything_to(partner=bool(home.partner_alive[t]))

        primary_wages = regime.salary_real * infl
        # annual bonus on the primary salary line: nominal value with optional
        # per-path lognormal noise (mean-1, expected bonus unchanged). Counts as
        # wages (FICA/SS/contribution headroom) but is kept out of the match base.
        if regime.bonus_real > 0.0:
            bvol = scenario.income.bonus_vol
            if bvol > 0.0 and income_z is not None:
                bmult = np.exp(income_z[:, t] * bvol - 0.5 * bvol * bvol)
            else:
                bmult = 1.0
            bonus_wages = regime.bonus_real * infl * bmult
        else:
            bonus_wages = zeros
        # secondary streams: nominal value with optional per-path lognormal noise
        # (mean-1, so the expected income is unchanged); primary stays predictable.
        # Only the filer's own wages (ss_covered) owe payroll tax and support
        # retirement contributions; rent, pensions and a spouse's pay do not.
        secondary_wages = zeros
        secondary_earned = zeros
        for real_val, vol, is_earned in secondary_income[t]:
            if vol > 0.0 and income_z is not None:
                mult = np.exp(income_z[:, t] * vol - 0.5 * vol * vol)
            else:
                mult = 1.0
            amount = real_val * infl * mult
            secondary_wages = secondary_wages + amount
            if is_earned:
                secondary_earned = secondary_earned + amount
        partner_wages = (home.partner_salary[t] + home.partner_bonus[t]) * infl
        wages = primary_wages + bonus_wages + secondary_wages + partner_wages
        own_earned = primary_wages + bonus_wages + secondary_earned
        earned = own_earned + partner_wages
        match_cap = (regime.match_pct * primary_wages
                     + home.partner_match_pct * home.partner_salary[t] * infl)
        ss_nom = ss_annual_real[t] * infl

        # RMD comes out of traditional accounts before anything else
        # Each owner's age decides when theirs start and how large they are.
        rmd = zeros
        if age >= rmd_age:
            rmd = (state.trad - state.trad_partner) / rmd_divisors[min(age, max(rmd_divisors))]
        if home.couple and home.partner_ages[t] >= partner_rmd_age:
            partner_rmd = state.trad_partner / rmd_divisors[
                min(int(home.partner_ages[t]), max(rmd_divisors))]
            state.trad_partner = state.trad_partner - partner_rmd
            rmd = rmd + partner_rmd
        state.trad = state.trad - rmd

        # 72(t) payments are forced out like an RMD, without the penalty. They are
        # sized once, at retirement, and stay level in nominal dollars. Until they end,
        # nothing else may leave that account or the penalty applies back to the start.
        access = _access(scenario, home, t, age, retirement_age)
        sepp = zeros
        if policy.early_access == "sepp" and t_retire <= t < sepp_end:
            if sepp_level is None:
                state.sepp = (state.trad - state.trad_partner) * policy.sepp_share
                state.trad = state.trad - state.sepp
                sepp_level = state.sepp * sepp_payment_rate(age, policy.sepp_rate)
            sepp = np.minimum(sepp_level, state.sepp)
            state.sepp = state.sepp - sepp
            rmd = rmd + sepp
        elif sepp_level is not None and t == sepp_end:
            state.trad = state.trad + state.sepp
            state.sepp = np.zeros(P)

        ess_nom, disc_nom, ess_med, disc_med = _expenses_for_year(
            scenario, t, age, infl, widowed, home_streams)
        # spending_scale flexes the controllable living-expense lever (used by the
        # max-sustainable-spend solver and the success surface). It leaves medical
        # streams unscaled (essential, ACA/IRMAA-coupled) and loan payments unscaled
        # (contractual), so the HSA medical offset below stays consistent.
        # spending_scale_from_age gates the lever to retirement-and-later years, so
        # the "max sustainable spending IN RETIREMENT" solver flexes only the
        # decumulation budget, not the accumulation-era expenses.
        # spending_scale may be a scalar (the common case) OR a per-path (P,) array:
        # the success surface evaluates several spending levels in ONE run by tiling
        # the path set and passing a per-path scale, which broadcasts cleanly here.
        gate_ok = spending_scale_from_age is None or age >= spending_scale_from_age
        scale_is_vector = isinstance(spending_scale, np.ndarray)
        if gate_ok and (scale_is_vector or spending_scale != 1.0):
            ess_nom = ess_med + (ess_nom - ess_med) * spending_scale
            disc_nom = disc_med + (disc_nom - disc_med) * spending_scale
        ess_nom = ess_nom + liab_payments[t]  # loan payments: essential, non-inflating
        # Children are a commitment, not a lever: neither spending scale nor guardrail.
        # The college fund pays first, so the spending rules see only what it leaves.
        college_nom = kids.college[t] * infl
        from_fund = college_saved = college_gain = zeros
        if college is not None:
            if t < min(kids.save_until, t_retire):
                college_saved = scenario.college_savings.annual_contribution * infl
            from_fund, left_over, college_gain = college.year(
                college_saved, college_nom, close=t == kids.close_at)
            college_unfunded_out[:, t] = college_nom - from_fund
            contrib_pools_out["college"][:, t] = college_saved
        childrens_benefits = benefits.childrens[t] * infl
        ess_nom = ess_nom + kids.upbringing[t] * infl + college_nom - from_fund

        if t >= t_retire and strat.kind == "percent_portfolio":
            # Portfolio-percentage family: discretionary spending is set from the
            # CURRENT balance each year, so it self-corrects with the market and
            # never depletes to zero. Essentials (medical + loan payments, already
            # folded into ess_nom) are funded first; whatever the rule leaves above
            # them becomes the discretionary budget. spend_mult is recomputed fresh
            # each year (no ratchet), unlike the guardrail path.
            #
            # The base is ACCESSIBLE (penalty-free) wealth, not total net worth:
            # before 59.5 the trad and Roth-growth balances are locked behind the
            # 10% penalty, so spending a % of them would propose withdrawals you
            # can't actually take (forcing the bridge to break). accessible() unlocks
            # trad/Roth-growth at 59.5 and seasoned ladder conversions before that,
            # so post-59.5 this equals total net worth.
            #
            # The year's RMD has already left the traditional pool but is money in
            # hand, so it stays in the base.
            pct_base = sum(state.accessible(access).values()) + rmd
            if strat.rate_mode == "vpw":
                rate = _vpw_rate(scenario.profile.horizon_age - age + 1, strat.vpw_real_return)
            else:
                rate = strat.rate
            # The share is what the portfolio supplies. Benefits, pensions and part-time
            # pay are spent on top of it, not saved.
            disc_target = np.maximum(
                rate * pct_base + ss_nom + childrens_benefits + wages - ess_nom, 0.0)
            # endowment (Yale) smoothing: blend the portfolio-driven target with
            # last year's realized discretionary, carried in real terms and reflated.
            if strat.smoothing > 0.0 and prev_disc_real is not None:
                disc_target = (strat.smoothing * (prev_disc_real * infl)
                               + (1.0 - strat.smoothing) * disc_target)
            if strat.bounded:
                disc_target = np.clip(disc_target, strat.floor_mult * disc_nom,
                                      strat.ceiling_mult * disc_nom)
            prev_disc_real = disc_target / np.maximum(infl, 1e-9)
            spend_mult = np.where(disc_nom > 1.0, disc_target / np.maximum(disc_nom, 1.0),
                                  np.ones_like(disc_target))
        elif guard.enabled and t >= t_retire:
            planned = ess_nom + disc_nom
            w = planned / np.maximum(portfolio_start, 1.0)
            if w0 is None:
                w0 = w.copy()
            spend_mult = np.where(w > w0 * (1 + guard.band),
                                  np.maximum(spend_mult * (1 - guard.cut), guard.floor_mult),
                                  spend_mult)
            spend_mult = np.where(w < w0 * (1 - guard.band),
                                  np.minimum(spend_mult * (1 + guard.boost), guard.cap_mult),
                                  spend_mult)

        expenses_nom = ess_nom + disc_nom * spend_mult
        medical_nom = ess_med + disc_med * spend_mult
        hsa_med = np.minimum(scenario.hsa.utilization * medical_nom, state.hsa)
        state.hsa = state.hsa - hsa_med
        oop_expenses = expenses_nom - hsa_med + college_saved

        # one-time events this year
        general_out = zeros
        forced: dict[WithdrawalSource, np.ndarray] = {}
        windfalls: list[tuple[AccountType, np.ndarray]] = []
        if college is not None and t == kids.close_at:
            windfalls.append((AccountType.taxable, left_over))
        for ev in onetime.get(t, []):
            amount_nom = abs(ev.amount) * infl
            if ev.amount < 0:
                windfalls.append((ev.account or AccountType.taxable, amount_nom))
            elif ev.account is None:
                general_out = general_out + amount_nom
            else:
                src = _FORCED_SOURCE[ev.account]
                forced[src] = forced.get(src, 0) + amount_nom
        # housing: down payment at purchase (from a chosen account, realizing any
        # gains; None routes it through the withdrawal policy like a general outflow);
        # net sale proceeds (windfall) at the sale year. Deterministic nominal scalars.
        if t in housing_forced:
            _acct, _amt = housing_forced[t]
            if _acct is None:
                general_out = general_out + (zeros + _amt)
            else:
                _src = _FORCED_SOURCE[_acct]
                forced[_src] = forced.get(_src, 0) + (zeros + _amt)
        if t in housing_windfall:
            _acct, _amt = housing_windfall[t]
            windfalls.append((_acct, zeros + _amt))

        # Rebalance realization: shifting the brokerage pool's asset mix
        # year-over-year sells appreciated holdings. The sold fraction of the
        # pool is the one-way turnover (the weight mass moving out of an asset);
        # the realized gain — turnover x the pool-average gain fraction — is
        # taxed as LTCG through the fixed point below, and the basis steps up
        # by the same amount (sell-and-rebuy). Tax-advantaged pools rebalance
        # free, so only taxable is charged. Year 0 assumes the starting
        # portfolio already sits at its target mix. This also prices a global
        # glidepath step whenever the brokerage follows the global allocation.
        w_tax = regime.weights_for("taxable")
        w_tax_prev = regimes[t - 1].weights_for("taxable") if t > 0 else w_tax
        sell_frac = sum(max(p - c, 0.0) for p, c in zip(w_tax_prev, w_tax))
        if sell_frac > 1e-12:
            gain_frac = np.divide(
                np.maximum(state.taxable - state.taxable_basis, 0.0),
                state.taxable, out=np.zeros(P), where=state.taxable > 0)
            rebal_gain = sell_frac * state.taxable * gain_frac
            state.taxable_basis = state.taxable_basis + rebal_gain
        else:
            rebal_gain = zeros

        # Interest is taxed the year it is paid, wherever it is held outside a
        # retirement account: the cash pool, and the bond and cash slices of the
        # brokerage. The brokerage part is reinvested, so it raises the basis.
        taxable_interest = state.taxable * (
            w_tax[1] * scenario.market.bond_yield + w_tax[2] * np.maximum(paths.cash[:, t], 0.0))
        interest = np.maximum(state.cash * paths.cash[:, t], 0.0) + taxable_interest
        dividends = state.taxable * w_tax[0] * div_yield

        limits = contribution_limits(age, infl, scenario.hsa.coverage,
                                      scenario.tables_year)
        if home.couple:
            nothing = {k: zeros for k in limits}
            limits = couple_limits(
                limits if home.you_alive[t] else nothing,
                contribution_limits(int(home.partner_ages[t]), infl, scenario.hsa.coverage,
                                    scenario.tables_year) if home.partner_alive[t] else nothing,
                own_earned, partner_wages,
                hsa_base_limit(scenario.hsa.coverage, scenario.tables_year) * infl)
        conv_active = (conv_rule.kind != "none") and (conv_start <= age <= conv_end)
        # Bracket-filled decumulation (59.5+ only) holds the traditional spending
        # draw under a taxable-income ceiling; the ladder then fills any room left.
        # Inert before 59.5, where traditional is locked behind the penalty anyway.
        wd_active = policy.mode == "bracket_filled" and access.trad
        itemizes = housing is not None and scenario.housing.itemize_deductions
        # IRMAA keys off MAGI from two years prior (the statutory lag), so it is a
        # known cost within the year: a conversion spike shows its surcharge two
        # years later. Lagged MAGI is nominal history compared against current-year
        # (inflation-scaled) thresholds, matching how the real brackets index. The
        # first two sim years have no history and use current-year MAGI instead,
        # solved with the rest of the year (only bites when the sim starts at 63+).
        surcharged = home.on_medicare(t, age, irmaa.start_age) if irmaa.enabled else 0
        irmaa_brackets = surcharge_brackets(joint, surcharged) if surcharged else None
        irmaa_lagged = surcharged > 0 and t >= 2
        # Marketplace cover lasts from the last job in the household to Medicare. A
        # couple's premium is for two, so one person pays half.
        insured = sum(a < aca.coverage_end_age for a in home.ages_alive(t, age))
        # In a couple the main person may have no job of their own: then cover came with
        # the partner's.
        no_job = home.couple and planned_pay[t] <= 0 and not any(
            is_earned and pay > 0 for pay, _, is_earned in secondary_income[t])
        job_over = age >= job_ends or not home.you_alive[t] or no_job
        aca_active = (aca.enabled and job_over and age >= aca.coverage_start_age
                      and partner_wages[0] <= 0 and insured > 0)
        aca_year = aca
        if home.couple and aca_active:
            aca_year = aca.model_copy(update={
                "benchmark_annual": aca.benchmark_annual * insured / 2,
                "actual_annual": aca.actual_annual * insured / 2, "fpl_base_single": 0.0})
        if aca_active and dependents is not None:
            # Children raise the poverty line, and with it the subsidy. The premium is
            # the household's own figure.
            two = home.couple and joint
            line = aca_year.fpl_base_single or tables_for["joint" if two else "single"].aca_fpl
            aca_year = aca_year.model_copy(update={
                "fpl_base_single": line + kids.dependents[t] * tables.aca_fpl_extra})

        def _ceiling(name: str, custom: float) -> float:
            return custom if name == "custom" else float(
                taxmod.ordinary_bracket_top(name, tables, 1.0))

        year = solve_year(
            YearRules(
                age=age, calendar_year=scenario.sim.start_year + t,
                tables=tables, tables_eff=tables_eff,
                state_rate=state_rate, state_taxes_ss=state_taxes_ss,
                waterfall=waterfall_by_year[t],
                withdrawal_order=policy.late_order if access.trad else policy.order,
                cash_buffer=policy.cash_buffer,
                allow_early_trad=policy.allow_early_trad_with_penalty,
                access=access,
                withdrawal_top=(_ceiling(policy.bracket_top, policy.custom_top)
                                if wd_active else None),
                conversion_amount=(conv_rule.annual_amount
                                   if conv_active and conv_rule.kind == "fixed" else None),
                conversion_top=(_ceiling(conv_rule.bracket_top, conv_rule.custom_top)
                                if conv_active and conv_rule.kind == "fill_bracket" else None),
                protect_aca_subsidy=conv_rule.kind != "none" and conv_rule.protect_aca_subsidy,
                aca=aca_year if aca_active else None,
                irmaa_brackets=irmaa_brackets if not irmaa_lagged else None,
                mortgage_interest=housing.interest[t] if itemizes else None,
                property_tax=housing.property_tax[t] if itemizes else 0.0,
                kids=dependents,
            ),
            YearInputs(
                state=state, infl=infl, wages=wages, earned=earned,
                partner_earned=partner_wages, match_cap=match_cap,
                ss_benefits=ss_nom, rmd=rmd, other_ordinary=college_gain, interest=interest, dividends=dividends,
                rebalance_gain=rebal_gain, 
                expenses=(oop_expenses + general_out + tables.early_penalty * college_gain
                          - childrens_benefits),
                irmaa_cost=(irmaa_surcharge(magi_hist[:, t - 2], irmaa_brackets, infl)
                            if irmaa_lagged else zeros),
                limits=limits, forced=forced,
            ),
        )
        wplan, need, conv = year.withdrawals, year.need, year.conversion

        # A percentage rule sets discretionary spending before the year's tax bill is
        # known, so late in a draw-down it can ask for slightly more than the accounts
        # hold after tax. The rule is a budget, not a commitment: trim discretionary
        # (down to its floor) before calling the year unfunded.
        if t >= t_retire and strat.kind == "percent_portfolio":
            disc_floor = strat.floor_mult * disc_nom if strat.bounded else 0.0
            flexible = np.maximum(disc_nom * spend_mult - disc_floor, 0.0)
            trimmed = np.minimum(wplan.shortfall, flexible)
            wplan.shortfall = wplan.shortfall - trimmed
            need = need - trimmed
            expenses_nom = expenses_nom - trimmed
            spend_mult = spend_mult - np.divide(
                trimmed, disc_nom, out=np.zeros(P), where=disc_nom > 1.0)
            prev_disc_real = disc_nom * spend_mult / np.maximum(infl, 1e-9)

        # ---- apply the converged plan
        magi_hist[:, t] = year.ordinary + year.ltcg
        apply_plan(state, wplan, access)
        # A path fails if spending went unfunded (hard shortfall) or, once retired,
        # could only be funded by tapping traditional accounts before 59.5 and paying
        # the 10% penalty: that means the retirement date was too early, and agrees
        # with the bridge's break definition (metrics.bridge_analysis). In a working
        # year the same withdrawal is a tight year, not a failed retirement. Its tax
        # and penalty are paid, and metrics.working_years_squeeze reports it.
        fail[:, t] = wplan.shortfall > 1.0
        if t >= t_retire:
            fail[:, t] |= wplan.penalty_base > 1.0
        shortfall_out[:, t] = wplan.shortfall
        # `need` holds the converged pre-withdrawal cash-flow gap (taxes included);
        # penalty_base is the early trad/HSA draw the 10% penalty falls on.
        need_out[:, t] = need
        rebal_out[:, t] = rebal_gain
        penalty_out[:, t] = tables.early_penalty * wplan.penalty_base
        # gross income that hit the year: wages, SS, RMD, investment income, and the
        # taxable portion of withdrawals (trad = ordinary, taxable sale = the gain).
        # Roth conversions are excluded — an internal transfer, not new income. The
        # denominator for the lifetime effective tax rate.
        gross_income_out[:, t] = (
            wages + ss_nom + rmd + interest + dividends
            + wplan.ordinary_income + wplan.ltcg_income + rebal_gain)
        wages_out[:, t] = wages
        for _src, _amt in wplan.takes.items():
            withdrawals_out.setdefault(
                _src.value, np.zeros((P, T), order="F"))[:, t] = _amt
        withdrawals_out["trad"][:, t] += sepp

        # marginal federal+state tax rate on the next dollar of Roth conversion
        # (ordinary income): captures the bracket, the Social Security
        # provisional-income "torpedo", and any long-term gains pushed out of the
        # 0% band. A finite difference around the converged plan — it tells you
        # what filling the bracket one notch higher would actually cost.
        deferred = year.contributions.get(AccountType.trad_401k, 0.0)

        def _tax_at(ordinary_income: np.ndarray) -> np.ndarray:
            return taxmod.tax_on_income(
                ordinary_income, year.ltcg, interest, ss_nom, tables, tables_eff, infl,
                state_rate, state_taxes_ss, year.itemized, dependents,
                earned - deferred).total

        bump = 1000.0 * infl
        # NIIT rides the readout too: the bumped ordinary income is not investment
        # income itself, but it raises MAGI and can drag more of the year's
        # dividends/interest/gains over the unindexed 3.8% threshold.
        conv_marginal_rate[:, t] = (
            _tax_at(year.ordinary_excl_ss + bump) - year.income_taxes) / bump

        # Tax attributable to THIS year's Roth conversion: the year's income tax
        # minus what it would have been with the conversion removed. The conversion
        # inflates ordinary income (and can drag SS into the tax base or push LTCG
        # out of the 0% band), so this counterfactual captures the full added tax —
        # the cash you must source to convert, distinct from the tax you'd owe
        # anyway. FICA/penalty don't depend on the conversion, so only fed+state move.
        if conv_active:
            conv_tax_out[:, t] = np.maximum(
                year.income_taxes - _tax_at(year.ordinary_excl_ss - conv), 0.0)

        # average (effective) fed+state income-tax rate on the year's taxable
        # income — the much-lower companion line to the marginal rate, which is
        # what people actually pay and tends to match a personal tax sheet.
        income_base = year.ordinary + year.ltcg
        effective_rate_out[:, t] = np.divide(
            year.income_taxes, income_base, out=np.zeros(P), where=income_base > 1.0)

        partner_share = _partner_share(partner_wages, earned)
        leftover = year.available
        for acc_type, amount in year.contributions.items():
            leftover = leftover - amount
            if acc_type is AccountType.taxable:
                state.taxable = state.taxable + amount
                state.taxable_basis = state.taxable_basis + amount
                contrib_pools_out["taxable"][:, t] += amount
            elif acc_type in (AccountType.trad_401k, AccountType.trad_ira):
                state.trad = state.trad + amount
                state.trad_partner = state.trad_partner + amount * partner_share
                contrib_pools_out["trad"][:, t] += amount
            elif acc_type in ROTH_TYPES:
                state.roth = state.roth + amount
                state.roth_partner = state.roth_partner + amount * partner_share
                state.roth_contrib_basis = state.roth_contrib_basis + amount
                contrib_pools_out["roth"][:, t] += amount
            elif acc_type is AccountType.hsa:
                state.hsa = state.hsa + amount
                contrib_pools_out["hsa"][:, t] += amount
            elif acc_type is AccountType.cash:
                state.cash = state.cash + amount
                contrib_pools_out["cash"][:, t] += amount
        state.cash = state.cash + np.maximum(leftover, 0.0)
        contrib_pools_out["cash"][:, t] += np.maximum(leftover, 0.0)
        state.trad = state.trad + year.match
        state.trad_partner = state.trad_partner + year.match * _partner_share(
            home.partner_match_pct * home.partner_salary[t] * infl, match_cap)
        contrib_pools_out["match"][:, t] = year.match

        if conv_active:
            state.convert(conv, t)
            conversions_out[:, t] = conv

        for acc_type, amount in windfalls:
            if acc_type is AccountType.cash:
                state.cash = state.cash + amount
            elif acc_type in (AccountType.trad_401k, AccountType.trad_ira):
                state.trad = state.trad + amount
            elif acc_type in ROTH_TYPES:
                state.roth = state.roth + amount
                state.roth_contrib_basis = state.roth_contrib_basis + amount
            elif acc_type is AccountType.hsa:
                state.hsa = state.hsa + amount
            else:
                state.taxable = state.taxable + amount
                state.taxable_basis = state.taxable_basis + amount

        state.taxable_basis = state.taxable_basis + dividends + taxable_interest

        # ---- growth and recording
        # Asset location: each invested pool earns its own blended return. The
        # fund expense ratio drags only the invested (stock + bond) share of
        # each pool; the cash pool is held directly, not in a fund. With no
        # per-pool overrides every pool's return equals the global blend and
        # the math reduces to the pre-asset-location behavior exactly.
        def _blend(w: tuple[float, float, float]) -> np.ndarray:
            return (w[0] * paths.stock[:, t] + w[1] * paths.bond[:, t]
                    + w[2] * paths.cash[:, t]) - expense_ratio * (w[0] + w[1])

        pool_returns = {p: _blend(regime.weights_for(p)) for p in INVESTED_POOLS}
        # Recorded portfolio return: the balance-weighted realized return across
        # the invested pools (net of fees) — what the portfolio actually earned.
        # Equals the global blend when pools share one mix; zero-balance years
        # fall back to the global blend so the fan chart has no holes.
        invested = {p: getattr(state, p) for p in INVESTED_POOLS}
        invested["trad"] = invested["trad"] + state.sepp
        invested_total = sum(invested.values())
        weighted_return = sum(invested[p] * pool_returns[p] for p in INVESTED_POOLS)
        port_return_out[:, t] = np.divide(
            weighted_return, invested_total,
            out=_blend(regime.weights), where=invested_total > 0)
        state.grow(pool_returns, paths.cash[:, t],
                   hsa_cash_buffer=scenario.hsa.cash_buffer * infl)
        if college is not None:
            stocks = kids.college_stocks(t) if t < kids.close_at else 0.0
            college.grow(_blend((stocks, 1.0 - stocks, 0.0)))
            college_out[:, t + 1] = college.balance

        nw[:, t + 1] = state.total_net_worth() - liab_balance[t + 1]
        for n in pool_names:
            pools[n][:, t + 1] = getattr(state, n) + (state.sepp if n == "trad" else 0.0)
        taxes_paid[:, t] = year.total_tax
        rmds_out[:, t] = rmd - sepp
        spending_mult_out[:, t] = spend_mult
        aca_subsidy_out[:, t] = year.aca_subsidy
        net_health_cost_out[:, t] = year.net_premium + year.irmaa_cost
        ss_out[:, t] = ss_nom + childrens_benefits
        expenses_out[:, t] = expenses_nom + from_fund
        contributions_out[:, t] = sum(year.contributions.values(), start=zeros) + year.match
        for src, amount in state.accessible(access).items():
            accessible_out.setdefault(src, np.zeros((P, T), order="F"))[:, t] = amount

    # die-with-zero floor: did each path end with at least the legacy target (real)?
    legacy_target = scenario.sim.legacy_target
    real_ending = nw[:, -1] / paths.cum_inflation[:, -1]
    legacy_met = real_ending >= legacy_target if legacy_target > 0 else np.ones(P, dtype=bool)

    result.legacy_met = legacy_met
    if shared is not None and shared.recording:
        shared.result = result
        shared.recording = False
    return result


_FORCED_SOURCE = {
    AccountType.taxable: WithdrawalSource.taxable,
    AccountType.cash: WithdrawalSource.cash,
    AccountType.trad_401k: WithdrawalSource.trad,
    AccountType.trad_ira: WithdrawalSource.trad,
    AccountType.roth_ira: WithdrawalSource.roth_basis,
    AccountType.roth_401k: WithdrawalSource.roth_basis,
    AccountType.hsa: WithdrawalSource.hsa,
}
