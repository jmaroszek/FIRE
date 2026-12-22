"""Federal and state tax math, vectorized across Monte Carlo paths.

Modeling boundary (see docs/ASSUMPTIONS.md): federal ordinary brackets + standard
deduction + LTCG stacking for a single filer, a couple filing jointly or a head of
household, NIIT on investment income, FICA on wages, a flat state rate, the child tax
credit and the 10% early-withdrawal penalty. No AMT, itemizing (beyond the housing
simplification), or other credits. Bracket thresholds are scaled by
each path's cumulative inflation factor; the NIIT and SS-provisional thresholds
are fixed in statute and intentionally left nominal.
"""

from __future__ import annotations

import json
from dataclasses import dataclass
from functools import lru_cache
from pathlib import Path
from typing import Literal

import numpy as np

DATA_DIR = Path(__file__).parent / "data"


# A surviving spouse is a widowed parent in the two years after the death.
FilingStatus = Literal["single", "joint", "surviving_spouse", "head_of_household"]


@dataclass(frozen=True)
class TaxTables:
    base_year: int
    standard_deduction: float
    ordinary_thresholds: np.ndarray  # upper bound of each bracket, inf-terminated
    ordinary_rates: np.ndarray
    ltcg_thresholds: np.ndarray
    ltcg_rates: np.ndarray
    ss_rate: float
    ss_wage_base: float
    medicare_rate: float
    additional_medicare_rate: float  # 0.9% above a fixed nominal wage threshold
    additional_medicare_threshold: float
    early_penalty: float
    ss_taxable_fraction: float  # statutory maximum (0.85) taxable share of benefits
    ss_base_lower: float  # provisional-income threshold where 50% taxation begins
    ss_base_upper: float  # provisional-income threshold where 85% taxation begins
    niit_rate: float  # Net Investment Income Tax rate (3.8%)
    niit_threshold: float  # NIIT MAGI threshold — statutory, NOT inflation-indexed
    additional_deduction_65: float  # extra standard deduction from age 65
    ss_bend_points: tuple[float, float]  # monthly AIME bend points
    ss_quarter_of_coverage: float  # earnings that buy one Social Security credit
    irmaa_tiers: tuple[tuple[float, float], ...]  # (MAGI threshold, annual Part B + D surcharge)
    aca_fpl: float  # poverty guideline that applies to this coverage year, one or two people
    aca_fpl_extra: float  # added to it for each further person
    aca_applicable_pct: tuple[tuple[float, float], ...]  # (FPL multiple, share of MAGI)
    child_credit: float  # per child under 17
    child_credit_refundable: float  # the part paid out when no tax is owed
    child_credit_phaseout_magi: float  # fixed in the law, not indexed
    family_max_bend_points: tuple[float, float, float]  # monthly PIA bend points


def nearest_published_year(years, plan_year: int | None) -> int:
    """The table year that governs a plan starting in `plan_year`: the latest
    published year not after it, or the earliest one for an older plan. `None`
    means the newest table."""
    available = sorted(int(y) for y in years)
    if plan_year is None:
        return available[-1]
    not_after = [y for y in available if y <= plan_year]
    return not_after[-1] if not_after else available[0]


@lru_cache(maxsize=None)
def _raw_tax_data() -> dict:
    return json.loads((DATA_DIR / "tax_data.json").read_text(encoding="utf-8"))


def load_tax_tables(plan_year: int | None = None,
                    status: FilingStatus = "single") -> TaxTables:
    """Tax parameters for a plan starting in `plan_year` (newest when None)."""
    return _tax_tables(nearest_published_year(_raw_tax_data()["years"], plan_year), status)


@lru_cache(maxsize=None)
def _tax_tables(table_year: int, filing: FilingStatus) -> TaxTables:
    raw = _raw_tax_data()
    year = raw["years"][str(table_year)]
    joint = filing == "joint"
    # A surviving spouse shares a couple's brackets, deduction and investment tax line. The
    # other limits fixed in the law are for joint returns only.
    couples_rates = joint or filing == "surviving_spouse"
    status, ss, aca = year["joint" if couples_rates else filing], year["social_security"], year["aca"]
    child, child_law = year["child_tax_credit"], raw["child_tax_credit_statutory"]
    # thresholds fixed in the law, never indexed
    fixed = raw["joint_statutory"] if joint else {**raw, **raw["fica"]}
    irmaa = year["irmaa_single"]
    irmaa_from = (year["irmaa_joint_thresholds"] if joint
                  else [tier["magi_threshold"] for tier in irmaa])

    def parse(brackets):
        thresholds = np.array(
            [np.inf if b["up_to"] is None else float(b["up_to"]) for b in brackets]
        )
        rates = np.array([b["rate"] for b in brackets])
        return thresholds, rates

    ord_thr, ord_rates = parse(status["ordinary_brackets"])
    ltcg_thr, ltcg_rates = parse(status["ltcg_brackets"])
    return TaxTables(
        base_year=table_year,
        standard_deduction=status["standard_deduction"],
        ordinary_thresholds=ord_thr,
        ordinary_rates=ord_rates,
        ltcg_thresholds=ltcg_thr,
        ltcg_rates=ltcg_rates,
        ss_rate=raw["fica"]["social_security_rate"],
        ss_wage_base=ss["wage_base"],
        medicare_rate=raw["fica"]["medicare_rate"],
        additional_medicare_rate=raw["fica"]["additional_medicare_rate"],
        additional_medicare_threshold=fixed["additional_medicare_threshold"],
        early_penalty=raw["early_withdrawal_penalty"],
        ss_taxable_fraction=raw["ss_taxable_fraction"],
        ss_base_lower=fixed["ss_provisional_base_lower"],
        ss_base_upper=fixed["ss_provisional_base_upper"],
        niit_rate=raw["niit_rate"],
        niit_threshold=(raw["joint_statutory"] if couples_rates else raw)["niit_magi_threshold"],
        additional_deduction_65=status["additional_deduction_65"],
        ss_bend_points=tuple(ss["bend_points"]),
        ss_quarter_of_coverage=ss["quarter_of_coverage"],
        irmaa_tiers=tuple(
            (above, 12 * (tier["part_b_monthly"] + tier["part_d_monthly"]))
            for above, tier in zip(irmaa_from, irmaa)),
        aca_fpl=aca["fpl_couple" if joint else "fpl_single"],
        aca_fpl_extra=aca["fpl_couple"] - aca["fpl_single"],
        aca_applicable_pct=tuple(tuple(row) for row in aca["applicable_pct"]),
        child_credit=child["per_child"],
        child_credit_refundable=child["refundable"],
        child_credit_phaseout_magi=child_law["phaseout_joint" if joint else "phaseout_single"],
        family_max_bend_points=tuple(ss["family_max_bend_points"]),
    )


_TOP_EDGE = 1e12  # stands in for the open-ended top bracket


@lru_cache(maxsize=64)
def _cumulative_schedule(thresholds: bytes, rates: bytes) -> tuple[np.ndarray, np.ndarray]:
    """Bracket edges and the total tax due at each of them."""
    edges = np.concatenate(([0.0], np.frombuffer(thresholds)[:-1], [_TOP_EDGE]))
    return edges, np.concatenate(([0.0], np.cumsum(np.diff(edges) * np.frombuffer(rates))))


def _schedule_tax(income: np.ndarray, thresholds: np.ndarray, rates: np.ndarray,
                  infl: np.ndarray | float) -> np.ndarray:
    """Tax from a bracket schedule whose thresholds scale with `infl`.

    A bracket schedule is a piecewise-linear function of income, so interpolate
    between the cumulative tax at each bracket edge instead of summing brackets.
    """
    edges, cumulative = _cumulative_schedule(thresholds.tobytes(), rates.tobytes())
    return np.interp(income / infl, edges, cumulative) * infl


def bracket_tax(income: np.ndarray, thresholds: np.ndarray, rates: np.ndarray,
                infl: np.ndarray | float) -> np.ndarray:
    """Tax on `income` with thresholds scaled by `infl`.

    income: (P,) taxable income (already net of deductions, >= 0)
    infl:   (P,) or scalar cumulative inflation factor for the year
    """
    return _schedule_tax(np.atleast_1d(np.asarray(income, dtype=float)), thresholds, rates,
                         np.asarray(infl, dtype=float))


def ltcg_stacked_tax(ordinary_taxable: np.ndarray, ltcg_taxable: np.ndarray,
                     tables: TaxTables, infl: np.ndarray | float) -> np.ndarray:
    """Tax on long-term gains stacked on top of ordinary taxable income: the gains
    schedule on everything, less the same schedule on the ordinary part below."""
    ordinary_taxable = np.atleast_1d(np.asarray(ordinary_taxable, dtype=float))
    ltcg_taxable = np.atleast_1d(np.asarray(ltcg_taxable, dtype=float))
    infl = np.asarray(infl, dtype=float)
    schedule = (tables.ltcg_thresholds, tables.ltcg_rates, infl)
    return (_schedule_tax(ordinary_taxable + ltcg_taxable, *schedule)
            - _schedule_tax(ordinary_taxable, *schedule))


def federal_tax(ordinary_income: np.ndarray, ltcg_income: np.ndarray,
                tables: TaxTables, infl: np.ndarray | float,
                itemized: np.ndarray | float = 0.0) -> tuple[np.ndarray, np.ndarray, np.ndarray]:
    """Federal tax given gross ordinary income and gross LTCG income.

    The deduction (the larger of the standard deduction and `itemized`, both
    nominal) applies to ordinary income first; any remainder shields LTCG.
    Returns (total_federal, ordinary_taxable, ltcg_taxable).
    """
    ordinary_income = np.maximum(np.asarray(ordinary_income, dtype=float), 0.0)
    ltcg_income = np.maximum(np.asarray(ltcg_income, dtype=float), 0.0)
    infl_arr = np.asarray(infl, dtype=float)
    std = tables.standard_deduction * infl_arr
    deduction = np.maximum(std, np.asarray(itemized, dtype=float))
    ordinary_taxable = np.maximum(ordinary_income - deduction, 0.0)
    leftover_deduction = np.maximum(deduction - ordinary_income, 0.0)
    ltcg_taxable = np.maximum(ltcg_income - leftover_deduction, 0.0)
    tax = bracket_tax(ordinary_taxable, tables.ordinary_thresholds, tables.ordinary_rates, infl)
    tax = tax + ltcg_stacked_tax(ordinary_taxable, ltcg_taxable, tables, infl)
    return tax, ordinary_taxable, ltcg_taxable


# State and local tax (SALT) deduction limit, IRC 164(b)(6)-(7) as amended in 2025:
# $40,000 in 2025 growing 1% a year through 2029, shrinking by 30% of income above
# $500,000 (also +1% a year) but never below $10,000, then a flat $10,000 from 2030.
# None of it follows inflation.
SALT_BASE_YEAR = 2025
SALT_LAST_RAISED_YEAR = 2029
SALT_CAP = 40_000.0
SALT_PHASEOUT_MAGI = 500_000.0
SALT_PHASEOUT_RATE = 0.30
SALT_FLOOR = 10_000.0
# Interest is deductible on this much home debt, also a flat nominal amount.
MORTGAGE_INTEREST_DEBT_LIMIT = 750_000.0


def salt_cap(year: int, magi: np.ndarray | float) -> np.ndarray:
    """Most state and local tax a filer can deduct in `year` at this income (nominal $)."""
    magi = np.asarray(magi, dtype=float)
    if year > SALT_LAST_RAISED_YEAR:
        return np.full_like(magi, SALT_FLOOR)
    growth = 1.01 ** max(year - SALT_BASE_YEAR, 0)
    phased = SALT_CAP * growth - SALT_PHASEOUT_RATE * np.maximum(
        magi - SALT_PHASEOUT_MAGI * growth, 0.0)
    return np.maximum(phased, SALT_FLOOR)


def taxable_social_security(
    other_income: np.ndarray, ss_benefits: np.ndarray, tables: TaxTables
) -> np.ndarray:
    """Federally taxable portion of Social Security benefits.

    Implements the IRS provisional-income test (Pub. 915 worksheet):

        provisional = other_income + 0.5 * benefits

    where ``other_income`` is all non-SS income (ordinary + capital gains, gross
    of the standard deduction). The taxable share steps 0% -> 50% -> 85% across
    two thresholds (``lower``, ``upper``):

        provisional <= lower:          0
        lower < provisional <= upper:  min(0.5*B, 0.5*(provisional - lower))
        provisional > upper:           min(0.85*B,
                                           0.85*(provisional - upper)
                                           + min(0.5*B, 0.5*(upper - lower)))

    The thresholds ($25,000 / $34,000 single, $32,000 / $44,000 joint) are fixed in statute and NOT indexed for
    inflation, so they are intentionally compared against NOMINAL income with no
    `infl` scaling. Over a long, inflating retirement this realistically drags a
    rising share of the benefit into tax — the Social Security "tax torpedo" —
    and is the reason a flat 85% assumption misleads bracket-management planning.
    """
    other = np.maximum(np.asarray(other_income, dtype=float), 0.0)
    ss = np.maximum(np.asarray(ss_benefits, dtype=float), 0.0)
    lower, upper, cap = tables.ss_base_lower, tables.ss_base_upper, tables.ss_taxable_fraction
    provisional = other + 0.5 * ss
    mid = np.minimum(0.5 * ss, 0.5 * np.maximum(provisional - lower, 0.0))
    high = np.minimum(
        cap * ss,
        cap * np.maximum(provisional - upper, 0.0) + np.minimum(0.5 * ss, 0.5 * (upper - lower)),
    )
    return np.where(provisional <= lower, 0.0, np.where(provisional <= upper, mid, high))


def niit_tax(investment_income: np.ndarray, magi: np.ndarray,
             tables: TaxTables) -> np.ndarray:
    """Net Investment Income Tax (IRC §1411): 3.8% on the lesser of net
    investment income (interest, dividends, capital gains — NOT wages, retirement
    distributions, conversions, or Social Security) and the MAGI excess over the
    statutory threshold ($200,000 single, $250,000 joint).

    The threshold is fixed in statute and NOT indexed for inflation, so — exactly
    like the SS provisional bases above — it is compared against NOMINAL MAGI with
    no `infl` scaling: over a long, inflating retirement a growing share of
    investment income drifts into the 3.8% band.
    """
    inv = np.maximum(np.asarray(investment_income, dtype=float), 0.0)
    magi = np.asarray(magi, dtype=float)
    excess = np.maximum(magi - tables.niit_threshold, 0.0)
    return tables.niit_rate * np.minimum(inv, excess)


def fica_tax(wages: np.ndarray, tables: TaxTables, infl: np.ndarray | float,
             partner_wages: np.ndarray | float = 0.0) -> np.ndarray:
    """Payroll tax on the household's `wages`, of which `partner_wages` are the
    partner's. Each person has their own Social Security wage cap; the extra Medicare
    tax looks at both paychecks together."""
    wages = np.asarray(wages, dtype=float)
    cap = tables.ss_wage_base * np.asarray(infl, dtype=float)
    ss = tables.ss_rate * (np.minimum(wages - partner_wages, cap) + np.minimum(partner_wages, cap))
    surtax = tables.additional_medicare_rate * np.maximum(
        wages - tables.additional_medicare_threshold, 0.0)
    return ss + tables.medicare_rate * wages + surtax


@dataclass(frozen=True)
class Dependents:
    """Children on the tax return this year."""

    under_17: int = 0  # the child tax credit
    older: int = 0  # the smaller credit for other dependents


def child_credit(tax: np.ndarray, magi: np.ndarray, earned: np.ndarray, kids: Dependents,
                 tables: TaxTables, infl: np.ndarray | float) -> np.ndarray:
    """Child tax credit and credit for other dependents (IRC 24), nominal. It can go past
    the `tax` owed only by the refundable part, which grows with
    `earned`, the pay that is taxed: 401(k) deferrals are not in it."""
    law = _raw_tax_data()["child_tax_credit_statutory"]
    full = kids.under_17 * tables.child_credit * infl + kids.older * law["other_dependent"]
    lost = law["phaseout_rate"] * np.maximum(magi - tables.child_credit_phaseout_magi, 0.0)
    credit = np.maximum(full - lost, 0.0)
    against_tax = np.minimum(credit, tax)
    refund = np.minimum(kids.under_17 * tables.child_credit_refundable * infl,
                        law["refund_rate"] * np.maximum(earned - law["refund_earnings_floor"], 0.0))
    return against_tax + np.minimum(credit - against_tax, refund)


@dataclass(frozen=True)
class TaxOnIncome:
    """Federal, NIIT and state income tax on one year's income. (P,) nominal."""
    taxable_ss: np.ndarray
    ordinary_taxable: np.ndarray
    ltcg_taxable: np.ndarray
    federal: np.ndarray  # after child credits, so it can be negative
    niit: np.ndarray
    state: np.ndarray

    @property
    def total(self) -> np.ndarray:
        return self.federal + self.niit + self.state


def tax_on_income(
    ordinary_excl_ss: np.ndarray, ltcg: np.ndarray, interest: np.ndarray,
    ss_benefits: np.ndarray, tables: TaxTables, tables_eff: TaxTables,
    infl: np.ndarray | float, state_rate: float, state_taxes_ss: bool = False,
    itemized: np.ndarray | float = 0.0,
    kids: Dependents | None = None, earned: np.ndarray | float = 0.0,
) -> TaxOnIncome:
    """Income tax given the year's income, before payroll tax and penalties.

    The engine also calls this for its what-ifs (one more converted dollar, no
    conversion at all), so every readout uses the same rules as the bill itself.
    Most states exempt Social Security, so benefits leave the state base unless
    `state_taxes_ss` is set.
    """
    taxable_ss = taxable_social_security(ordinary_excl_ss + ltcg, ss_benefits, tables)
    ordinary = ordinary_excl_ss + taxable_ss
    fed, ord_taxable, ltcg_taxable = federal_tax(ordinary, ltcg, tables_eff, infl, itemized)
    # NIIT: investment income = LTCG (incl. qualified dividends) + interest;
    # MAGI ~= AGI = ordinary (incl. taxable SS) + LTCG. Conversions and trad
    # withdrawals are NOT investment income, but they raise MAGI — pulling more
    # investment income over the unindexed threshold (captured here naturally).
    niit = niit_tax(ltcg + interest, ordinary + ltcg, tables)
    if kids is not None:
        fed = fed - child_credit(fed, ordinary + ltcg, np.asarray(earned, dtype=float),
                                 kids, tables, infl)
    state_base = ord_taxable + ltcg_taxable
    if not state_taxes_ss:
        state_base = np.maximum(state_base - taxable_ss, 0.0)
    return TaxOnIncome(taxable_ss=taxable_ss, ordinary_taxable=ord_taxable,
                       ltcg_taxable=ltcg_taxable, federal=fed, niit=niit,
                       state=state_rate * state_base)


@dataclass(frozen=True)
class IncomeTax:
    """One year's income tax, decomposed. All fields are (P,) nominal arrays."""
    ordinary_excl_ss: np.ndarray   # ordinary income before the taxable-SS add-back
    ltcg: np.ndarray               # long-term gains + qualified dividends
    taxable_ss: np.ndarray         # taxable portion of the SS benefit
    ordinary: np.ndarray           # ordinary_excl_ss + taxable_ss
    ordinary_taxable: np.ndarray   # ordinary after the standard deduction
    ltcg_taxable: np.ndarray       # LTCG stacked above ordinary
    federal: np.ndarray
    niit: np.ndarray               # 3.8% Net Investment Income Tax
    state: np.ndarray
    fica: np.ndarray
    penalty: np.ndarray
    total: np.ndarray              # federal + niit + state + fica + penalty


def income_tax(
    *,
    wages: np.ndarray,
    pretax: np.ndarray,
    rmd: np.ndarray,
    conversions: np.ndarray,
    withdrawal_ordinary: np.ndarray,
    cash_interest: np.ndarray,
    dividends: np.ndarray,
    withdrawal_ltcg: np.ndarray,
    withdrawal_penalty_base: np.ndarray,
    ss_benefits: np.ndarray,
    tables: TaxTables,
    tables_eff: TaxTables,
    infl: np.ndarray | float,
    state_rate: float,
    itemized: np.ndarray | float = 0.0,
    state_taxes_ss: bool = False,
    payroll_wages: np.ndarray | None = None,
    partner_wages: np.ndarray | float = 0.0,
    kids: Dependents | None = None,
    deferred: np.ndarray | float = 0.0,
) -> IncomeTax:
    """Total income tax for one year, co-resolving the Social Security
    provisional-income test (the "tax torpedo") and LTCG stacking.

    Ordinary income is wages net of pretax contributions, plus RMDs, Roth
    conversions, traditional/HSA withdrawals, and cash interest; the taxable
    portion of Social Security (decided by the provisional-income test on
    everything else) is then stacked on top — a flat fraction would hide that
    torpedo from bracket-management decisions. `tables` carries the statutory
    SS/FICA/penalty params; `tables_eff` carries the (possibly sunset-adjusted)
    brackets used for the income tax itself. `payroll_wages` is the part of `wages`
    that owes FICA (all of it when omitted), and `partner_wages` the partner's
    share of that. `kids` brings the child tax credit, and `deferred` is the part of
    `pretax` that went into a 401(k). Pure — array inputs are (P,) nominal.
    """
    ordinary_excl_ss = (
        np.maximum(wages - pretax, 0.0)
        + rmd + conversions + withdrawal_ordinary + cash_interest
    )
    ltcg = dividends + withdrawal_ltcg
    owes_payroll = wages if payroll_wages is None else payroll_wages
    on = tax_on_income(ordinary_excl_ss, ltcg, cash_interest, ss_benefits, tables,
                       tables_eff, infl, state_rate, state_taxes_ss, itemized,
                       kids, owes_payroll - deferred)
    fica = fica_tax(owes_payroll, tables, infl, partner_wages)
    penalty = tables.early_penalty * withdrawal_penalty_base
    return IncomeTax(
        ordinary_excl_ss=ordinary_excl_ss, ltcg=ltcg, taxable_ss=on.taxable_ss,
        ordinary=ordinary_excl_ss + on.taxable_ss, ordinary_taxable=on.ordinary_taxable,
        ltcg_taxable=on.ltcg_taxable, federal=on.federal, niit=on.niit, state=on.state,
        fica=fica, penalty=penalty, total=on.total + fica + penalty,
    )


def ordinary_bracket_top(name: str, tables: TaxTables, infl: np.ndarray | float) -> np.ndarray:
    """Nominal taxable-income level at the top of a named bracket (for
    fill-to-bracket Roth conversions). 'std_deduction' returns 0 taxable income
    (i.e. convert up to the deduction only)."""
    infl = np.asarray(infl, dtype=float)
    if name == "std_deduction":
        return np.zeros_like(infl)
    rate = {"10": 0.10, "12": 0.12, "22": 0.22}[name]
    idx = int(np.argmax(np.isclose(tables.ordinary_rates, rate)))
    return tables.ordinary_thresholds[idx] * infl
