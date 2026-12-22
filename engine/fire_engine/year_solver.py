"""Solve one simulated year's circular cash flow.

Taxes depend on withdrawals and conversions, withdrawals depend on taxes and
health premiums, premiums depend on income, and contributions depend on whatever
is left. `solve_year` iterates that loop until no figure moves by more than
`TOLERANCE` (today's dollars) on any path.

Paths settle at different speeds, so finished paths are set aside and only the
rest keep iterating. Nothing here changes the portfolio: the engine applies the
returned plan.
"""

from __future__ import annotations

from dataclasses import dataclass, fields

import numpy as np

from . import taxes as taxmod
from .accounts import Access, PortfolioState, WithdrawalPlan, plan_withdrawals
from .contributions import allocate_waterfall
from .health_costs import (
    ACA_CLIFF_FPL,
    ACA_CLIFF_MARGIN,
    aca_subsidy as aca_credit,
    irmaa_surcharge,
)
from .scenario import AccountType, ACAConfig, IRMAABracket, WaterfallStep, WithdrawalSource

TOLERANCE = 1.0
MAX_ITERATIONS = 40
# Shrink the working arrays only when it saves at least this share of the paths.
COMPACT_BELOW = 0.7


@dataclass(frozen=True)
class YearRules:
    """What is the same on every path this year."""

    age: int
    calendar_year: int
    tables: taxmod.TaxTables
    tables_eff: taxmod.TaxTables  # with any regime shock and the 65+ deduction
    state_rate: float
    state_taxes_ss: bool
    waterfall: list[WaterfallStep]
    withdrawal_order: list[WithdrawalSource]
    cash_buffer: float  # today's $
    allow_early_trad: bool
    access: Access  # whose retirement money is penalty-free
    # Taxable income (today's $) that traditional spending draws may fill; None = no cap.
    withdrawal_top: float | None = None
    # Roth conversions: a fixed amount or a taxable-income ceiling, both today's $.
    conversion_amount: float | None = None
    conversion_top: float | None = None
    protect_aca_subsidy: bool = False
    aca: ACAConfig | None = None  # None when no marketplace coverage this year
    irmaa_brackets: list[IRMAABracket] | None = None  # set only without lagged income
    # Homeowner deductions (nominal); None = take the standard deduction.
    mortgage_interest: float | None = None
    property_tax: float = 0.0
    kids: taxmod.Dependents | None = None


@dataclass
class YearInputs:
    """What differs by path. Every array is (P,) nominal dollars."""

    state: PortfolioState
    infl: np.ndarray
    wages: np.ndarray
    earned: np.ndarray  # wages that owe payroll tax
    partner_earned: np.ndarray  # the partner's part of them
    match_cap: np.ndarray  # most the employers will match
    ss_benefits: np.ndarray
    rmd: np.ndarray
    other_ordinary: np.ndarray  # taxed as ordinary income, but no cash of its own
    interest: np.ndarray
    dividends: np.ndarray
    rebalance_gain: np.ndarray
    expenses: np.ndarray  # out of pocket, one-time outflows included
    irmaa_cost: np.ndarray
    limits: dict[str, np.ndarray]
    forced: dict[WithdrawalSource, np.ndarray]

    def take(self, idx: np.ndarray) -> "YearInputs":
        return YearInputs(**{f.name: _take(getattr(self, f.name), idx) for f in fields(self)})


@dataclass
class YearSolution:
    """The settled year. Every array is (P,) nominal dollars."""

    ordinary_excl_ss: np.ndarray
    ordinary: np.ndarray
    ltcg: np.ndarray
    income_taxes: np.ndarray  # federal + NIIT + state
    total_tax: np.ndarray  # with payroll tax and penalties
    itemized: np.ndarray
    aca_subsidy: np.ndarray
    net_premium: np.ndarray
    irmaa_cost: np.ndarray
    available: np.ndarray  # surplus before contributions
    need: np.ndarray  # gap that withdrawals must cover
    contributions: dict[AccountType, np.ndarray]
    pretax: np.ndarray
    match: np.ndarray
    conversion: np.ndarray
    withdrawals: WithdrawalPlan

    def put(self, idx: np.ndarray, part: "YearSolution") -> None:
        """Write the solution of a subset of paths into this one."""
        for f in fields(self):
            _put(getattr(self, f.name), idx, getattr(part, f.name))


def _take(value, idx):
    if isinstance(value, dict):
        return {k: v[idx] for k, v in value.items()}
    if isinstance(value, PortfolioState):
        return value.subset(idx)
    return value[idx]


def _put(target, idx, part) -> None:
    if isinstance(target, dict):
        for k in target:
            target[k][idx] = part[k]
    elif isinstance(target, WithdrawalPlan):
        for f in fields(target):
            _put(getattr(target, f.name), idx, getattr(part, f.name))
    else:
        target[idx] = part


def solve_year(rules: YearRules, inputs: YearInputs) -> YearSolution:
    x = inputs
    zeros = np.zeros_like(x.infl)
    # (pretax, 401(k) part of it, conversion, withdrawal ordinary, withdrawal gains,
    # penalty base, itemized)
    guess = (zeros,) * 7
    solution: YearSolution | None = None
    active: np.ndarray | None = None  # indices still iterating; None = every path

    for _ in range(MAX_ITERATIONS):
        latest, outcome = _iterate(rules, x, guess)
        moved = np.zeros(len(x.infl), dtype=bool)
        for new, old in zip(outcome, guess):
            moved |= np.abs(new - old) > TOLERANCE * x.infl

        if solution is None:
            solution = latest
        elif active is None:
            solution = latest
        else:
            solution.put(active, latest)

        n_moved = int(np.count_nonzero(moved))
        if n_moved == 0:
            break
        if n_moved < COMPACT_BELOW * len(moved):
            keep = np.flatnonzero(moved)
            active = keep if active is None else active[keep]
            x = x.take(keep)
            guess = tuple(g[keep] for g in outcome)
        else:
            guess = outcome
    return solution


def _iterate(rules: YearRules, x: YearInputs, guess: tuple) -> tuple[YearSolution, tuple]:
    """One pass: tax the guessed plan, then re-plan with that tax bill."""
    pretax, deferred, conv, w_ordinary, w_ltcg, w_penalty, itemized = guess
    infl, tables = x.infl, rules.tables
    zeros = np.zeros_like(infl)

    # The tax bill resolves the Social Security provisional-income test and the
    # stacking of gains itself; see taxes.income_tax.
    tax = taxmod.income_tax(
        wages=x.wages, payroll_wages=x.earned,
        partner_wages=x.partner_earned, pretax=pretax, deferred=deferred, rmd=x.rmd + x.other_ordinary,
        conversions=conv,
        withdrawal_ordinary=w_ordinary, cash_interest=x.interest,
        dividends=x.dividends, withdrawal_ltcg=w_ltcg + x.rebalance_gain,
        withdrawal_penalty_base=w_penalty, ss_benefits=x.ss_benefits,
        tables=tables, tables_eff=rules.tables_eff, infl=infl,
        state_rate=rules.state_rate, itemized=itemized,
        state_taxes_ss=rules.state_taxes_ss, kids=rules.kids,
    )
    agi = tax.ordinary + tax.ltcg

    # Homeowners may itemize: mortgage interest plus property and state income tax
    # up to the SALT cap. The tax engine takes the larger of this and the standard
    # deduction.
    if rules.mortgage_interest is not None:
        itemized = rules.mortgage_interest + np.minimum(
            rules.property_tax + tax.state, taxmod.salt_cap(rules.calendar_year, agi))

    # Health costs key off MAGI. ACA MAGI adds back untaxed Social Security;
    # Medicare surcharges use AGI.
    subsidy = net_premium = zeros
    irmaa_cost = x.irmaa_cost
    aca = rules.aca
    if aca is not None:
        aca_magi = tax.ordinary_excl_ss + tax.ltcg + x.ss_benefits
        fpl = (aca.fpl_base_single or tables.aca_fpl) * infl
        premium = aca.actual_annual * infl
        subsidy = aca_credit(aca_magi, fpl, aca.benchmark_annual * infl, premium,
                             aca.subsidy_rules, tables.aca_applicable_pct)
        net_premium = np.maximum(premium - subsidy, 0.0)
    if rules.irmaa_brackets is not None:
        irmaa_cost = irmaa_surcharge(agi, rules.irmaa_brackets, infl)

    cash_flow = (x.wages + x.ss_benefits + x.rmd - tax.total - x.expenses
                 - net_premium - irmaa_cost)
    available = np.maximum(cash_flow, 0.0)
    need = np.maximum(-cash_flow, 0.0)

    # Tax-advantaged contributions require earned income (IRS compensation rule);
    # without wages, surplus flows to the unlimited steps.
    limits = {k: np.minimum(v, x.earned) for k, v in x.limits.items()}
    contrib, new_pretax, match = allocate_waterfall(
        available, rules.waterfall, limits, x.match_cap, infl)

    # Room for ordinary income under a taxable-income ceiling, before this year's
    # discretionary traditional draw and conversion.
    deduction = np.maximum(rules.tables_eff.standard_deduction * infl, itemized)
    trad_cap = None
    if rules.withdrawal_top is not None:
        involuntary = tax.ordinary - w_ordinary - conv
        trad_cap = np.maximum(rules.withdrawal_top * infl + deduction - involuntary, 0.0)

    def withdraw(cap: np.ndarray | None) -> WithdrawalPlan:
        return plan_withdrawals(
            x.state, need, rules.age, rules.withdrawal_order,
            cash_buffer_nominal=rules.cash_buffer * infl,
            allow_early_trad=rules.allow_early_trad,
            forced=x.forced or None,
            trad_ordinary_cap=cap,
            access=rules.access,
        )

    if (rules.protect_aca_subsidy and aca is not None and aca.subsidy_rules == "current_law"
            and WithdrawalSource.trad in rules.withdrawal_order):
        # Traditional money may fill the room left under the income limit, and Roth money
        # covers the rest. Where Roth cannot cover it the subsidy is lost either way, so
        # the Roth is kept.
        room = np.maximum(ACA_CLIFF_MARGIN * ACA_CLIFF_FPL * fpl
                          - (aca_magi - conv - w_ordinary), 0.0)
        usual = np.full_like(infl, np.inf) if trad_cap is None else trad_cap
        plan = withdraw(np.minimum(usual, room))
        lost = plan.ordinary_income > room + 1.0
        if lost.any():
            plan = withdraw(np.where(lost, usual, np.minimum(usual, room)))
    else:
        plan = withdraw(trad_cap)

    new_conv = zeros
    if rules.conversion_amount is not None or rules.conversion_top is not None:
        if rules.conversion_amount is not None:
            target = rules.conversion_amount * infl
        else:
            # use the traditional draw just planned, not the guess: it settles sooner
            other = tax.ordinary - conv - w_ordinary + plan.ordinary_income
            target = np.maximum(rules.conversion_top * infl + deduction - other, 0.0)
        if rules.protect_aca_subsidy and aca is not None:
            room = ACA_CLIFF_MARGIN * ACA_CLIFF_FPL * fpl - (aca_magi - conv)
            target = np.minimum(target, np.maximum(room, 0.0))
        new_conv = np.minimum(
            target, np.maximum(x.state.trad - plan.takes[WithdrawalSource.trad], 0.0))

    solution = YearSolution(
        ordinary_excl_ss=tax.ordinary_excl_ss, ordinary=tax.ordinary, ltcg=tax.ltcg,
        income_taxes=tax.federal + tax.niit + tax.state, total_tax=tax.total,
        itemized=itemized, aca_subsidy=subsidy, net_premium=net_premium,
        irmaa_cost=irmaa_cost, available=available, need=need, contributions=contrib,
        pretax=new_pretax, match=match, conversion=new_conv, withdrawals=plan,
    )
    outcome = (new_pretax, contrib.get(AccountType.trad_401k, zeros), new_conv, plan.ordinary_income, plan.ltcg_income,
               plan.penalty_base, itemized)
    return solution, outcome
