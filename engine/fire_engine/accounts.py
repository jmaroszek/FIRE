"""Portfolio state and withdrawal mechanics, vectorized across paths.

Account types merge into five tax pools (taxable, traditional, Roth, HSA, cash);
per-account granularity below the pool level is not tax-relevant (ASSUMPTIONS.md).

Roth accounting follows IRS ordering: direct contribution basis first, then
conversion principal (FIFO, penalty-free 5 tax years after conversion or at
59.5+), then earnings (qualified at 59.5+). The annual grain means "59.5" is
implemented as the year the simulated person turns 60.
"""

from __future__ import annotations

from dataclasses import dataclass, field

import numpy as np

from .constants import (
    CONVERSION_SEASONING_YEARS,
    HSA_PENALTY_FREE_AGE,
    PENALTY_FREE_AGE,
)
from .scenario import (
    AccountType,
    ROTH_TYPES,
    TRAD_TYPES,
    Scenario,
    WithdrawalSource,
)


def _share(part: np.ndarray, whole: np.ndarray) -> np.ndarray:
    return np.divide(part, whole, out=np.zeros_like(whole), where=whole > 0)


class CollegeFund:
    """A 529 plan on every path, nominal."""

    def __init__(self, balance: np.ndarray, basis: np.ndarray):
        self.balance = balance
        self.basis = basis  # what was put in, which is never taxed

    @classmethod
    def of(cls, scenario: Scenario, n_paths: int) -> "CollegeFund | None":
        plan = scenario.college_savings
        if not any(c.college_annual > 0 for c in scenario.children) \
                or plan.balance + plan.annual_contribution <= 0:
            return None
        basis = plan.contributed if plan.contributed is not None else plan.balance
        return cls(np.full(n_paths, plan.balance), np.full(n_paths, min(basis, plan.balance)))

    def year(self, saved: np.ndarray, cost: np.ndarray,
             close: bool) -> tuple[np.ndarray, np.ndarray, np.ndarray]:
        """Add `saved` and pay what it can of `cost`. Once college is over, `close` pays out
        the rest. Returns (paid for college, paid out, the taxable gain in that)."""
        self.balance = self.balance + saved
        self.basis = self.basis + saved
        paid = np.minimum(cost, self.balance)
        self.basis = self.basis * (1.0 - _share(paid, self.balance))
        self.balance = self.balance - paid
        nothing = np.zeros_like(paid)
        if not close:
            return paid, nothing, nothing
        left, gain = self.balance, np.maximum(self.balance - self.basis, 0.0)
        self.balance, self.basis = nothing, nothing
        return paid, left, gain

    def grow(self, returns: np.ndarray) -> None:
        self.balance = self.balance * (1.0 + returns)


class PortfolioState:
    """All balances are (n_paths,) float arrays in nominal dollars."""

    def __init__(self, scenario: Scenario, n_paths: int, balance_scale: float = 1.0):
        z = lambda: np.zeros(n_paths)
        self.n_paths = n_paths
        self.taxable = z()
        self.taxable_basis = z()
        self.trad = z()
        # the partner's part of `trad` and `roth`, whose age rules are their own
        self.trad_partner = z()
        self.roth_partner = z()
        # the traditional account paying a 72(t) schedule, untouchable until it ends
        self.sepp = z()
        self.roth = z()
        self.roth_contrib_basis = z()
        self.conv_total = z()  # all conversion principal still in the Roth
        self.conv_matured = z()  # seasoned (5yr) conversion principal
        self.hsa = z()
        self.cash = z()
        # money for college, or None when there is no plan for it
        self.college = CollegeFund.of(scenario, n_paths)
        # conversions made during the sim, by sim-year index (for seasoning)
        self.conv_by_year: dict[int, np.ndarray] = {}
        # pre-existing conversions scheduled to mature at sim-year index
        self.pending_maturity: dict[int, float] = {}

        for acc in scenario.accounts:
            bal = acc.balance * balance_scale
            partners = acc.owner == "partner" and scenario.partner.enabled
            if acc.type is AccountType.taxable:
                self.taxable += bal
                basis = acc.cost_basis if acc.cost_basis is not None else acc.balance
                self.taxable_basis += basis * balance_scale
            elif acc.type in TRAD_TYPES:
                self.trad += bal
                self.trad_partner += bal * partners
            elif acc.type in ROTH_TYPES:
                self.roth += bal
                self.roth_partner += bal * partners
                self.roth_contrib_basis += acc.roth_contribution_basis * balance_scale
                for year, amount in acc.roth_conversions.items():
                    amt = amount * balance_scale
                    self.conv_total += amt
                    t_mature = int(year) + CONVERSION_SEASONING_YEARS - scenario.sim.start_year
                    if t_mature <= 0:
                        self.conv_matured += amt
                    else:
                        self.pending_maturity[t_mature] = (
                            self.pending_maturity.get(t_mature, 0.0) + amt
                        )
            elif acc.type is AccountType.hsa:
                self.hsa += bal
            elif acc.type is AccountType.cash:
                self.cash += bal

    def subset(self, idx: np.ndarray) -> "PortfolioState":
        """A copy of the balances for some of the paths, for planning a year."""
        sub = object.__new__(PortfolioState)
        sub.n_paths = len(idx)
        for name in ("taxable", "taxable_basis", "trad", "trad_partner", "roth",
                     "roth_partner", "roth_contrib_basis", "conv_total", "conv_matured", "hsa", "cash"):
            setattr(sub, name, getattr(self, name)[idx])
        return sub

    def season_conversions(self, t: int) -> None:
        """At sim-year t, conversions made at t-5 (and scheduled pre-existing
        rungs) become penalty-free."""
        if t in self.pending_maturity:
            self.conv_matured += self.pending_maturity.pop(t)
        rung = self.conv_by_year.get(t - CONVERSION_SEASONING_YEARS)
        if rung is not None:
            self.conv_matured += rung
        # An owner past 59.5 may have spent it before its five years were up.
        np.minimum(self.conv_matured, self.conv_total, out=self.conv_matured)

    def convert(self, amount: np.ndarray, t: int) -> None:
        amount = np.minimum(amount, self.trad)
        partners = amount * _share(self.trad_partner, self.trad)
        self.trad_partner -= partners
        self.roth_partner += partners
        self.trad -= amount
        self.roth += amount
        self.conv_total += amount
        self.conv_by_year[t] = self.conv_by_year.get(t, 0) + amount

    def total_net_worth(self) -> np.ndarray:
        return self.taxable + self.trad + self.sepp + self.roth + self.hsa + self.cash

    def grow(self, blended_return: np.ndarray | dict[str, np.ndarray],
             cash_return: np.ndarray,
             hsa_cash_buffer: np.ndarray | float = 0.0) -> None:
        """Apply end-of-year returns. Each invested pool earns its own blended
        return (asset location); the cash pool earns the cash return. A single
        array applies one blended return to every invested pool (the pre-
        asset-location behavior). The first `hsa_cash_buffer` nominal dollars
        of the HSA stay uninvested at the cash return. Basis amounts are
        nominal and do not grow."""
        if not isinstance(blended_return, dict):
            blended_return = {p: blended_return for p in ("taxable", "trad", "roth", "hsa")}
        self.taxable *= 1.0 + blended_return["taxable"]
        self.trad *= 1.0 + blended_return["trad"]
        self.trad_partner *= 1.0 + blended_return["trad"]
        self.sepp *= 1.0 + blended_return["trad"]
        self.roth *= 1.0 + blended_return["roth"]
        self.roth_partner *= 1.0 + blended_return["roth"]
        hsa_invested = np.maximum(self.hsa - hsa_cash_buffer, 0.0)
        hsa_parked = self.hsa - hsa_invested
        self.hsa = hsa_parked * (1.0 + cash_return) + hsa_invested * (1.0 + blended_return["hsa"])
        self.cash *= 1.0 + cash_return

    def leave_everything_to(self, partner: bool) -> None:
        """After a death the survivor owns it all."""
        self.trad_partner = self.trad.copy() if partner else np.zeros(self.n_paths)
        self.roth_partner = self.roth.copy() if partner else np.zeros(self.n_paths)

    def open_trad(self, access: "Access") -> np.ndarray:
        return _open_part(self.trad, self.trad_partner, access.your_trad, access.partner_trad)

    def open_roth_parts(self, access: "Access") -> tuple[np.ndarray, np.ndarray, np.ndarray]:
        """(contributions, conversions, earnings) that can leave the Roth untaxed.
        Conversions open after five years, or at the owner's 59.5 as earnings do. After
        losses the account can hold less than was put in, and contributions come out first."""
        basis = np.minimum(self.roth_contrib_basis, self.roth)
        rest = self.roth - basis
        if access.your_roth and access.partner_roth:
            matured = np.minimum(self.conv_total, rest)
            return basis, matured, rest - matured
        if not (access.your_roth or access.partner_roth):
            return basis, np.minimum(self.conv_matured, rest), np.zeros(self.n_paths)
        theirs = _share(self.roth_partner, self.roth)
        share = theirs if access.partner_roth else 1.0 - theirs
        waiting = np.maximum(self.conv_total - self.conv_matured, 0.0)
        matured = np.minimum(self.conv_matured + share * waiting, rest)
        return basis, matured, share * np.maximum(rest - self.conv_total, 0.0)

    def accessible(self, access: "Access") -> dict[str, np.ndarray]:
        """Penalty-free accessible dollars by source."""
        basis, matured, earnings = self.open_roth_parts(access)
        return {
            "cash": self.cash.copy(),
            "taxable": self.taxable.copy(),
            "roth_basis": basis,
            "roth_matured_conversions": matured,
            "trad": self.open_trad(access),
            "hsa": self.hsa.copy() if access.hsa else np.zeros(self.n_paths),
            "roth_earnings": earnings,
        }


@dataclass(frozen=True)
class Access:
    """Whose retirement money can be drawn without a penalty this year. For one person the
    partner's flags repeat their own."""

    your_trad: bool
    partner_trad: bool
    your_roth: bool  # Roth earnings, from 59.5
    partner_roth: bool
    hsa: bool  # for anything, from 65

    @property
    def trad(self) -> bool:
        return self.your_trad or self.partner_trad

    @classmethod
    def at_age(cls, age: int, trad_open: bool | None = None) -> "Access":
        """For one person. `trad_open` overrides 59.5, for the Rule of 55."""
        late = age >= PENALTY_FREE_AGE
        trad = late if trad_open is None else trad_open
        return cls(trad, trad, late, late, age >= HSA_PENALTY_FREE_AGE)


def _open_part(total: np.ndarray, partners: np.ndarray, yours_open: bool,
               partners_open: bool) -> np.ndarray:
    if yours_open and partners_open:
        return total.copy()
    if yours_open:
        return total - partners
    return partners.copy() if partners_open else np.zeros_like(total)


@dataclass
class WithdrawalPlan:
    """A computed (not yet applied) set of withdrawals for one year."""

    takes: dict[WithdrawalSource, np.ndarray] = field(default_factory=dict)
    shortfall: np.ndarray | None = None
    # tax characterization
    ordinary_income: np.ndarray | None = None  # trad + HSA(65+) withdrawals
    ltcg_income: np.ndarray | None = None  # realized gains from taxable sales
    penalty_base: np.ndarray | None = None  # early trad withdrawals (10% penalty)


def plan_withdrawals(
    state: PortfolioState,
    need: np.ndarray,
    age: int,
    order: list[WithdrawalSource],
    cash_buffer_nominal: np.ndarray,
    allow_early_trad: bool,
    forced: dict[WithdrawalSource, np.ndarray] | None = None,
    trad_ordinary_cap: np.ndarray | None = None,
    access: Access | None = None,
) -> WithdrawalPlan:
    """Plan withdrawals to cover `need`, walking the policy order.

    Pure planning: reads balances, never mutates. `forced` takes (from
    one-time events with an explicit source account) are drawn first from
    their source regardless of policy order; any unfillable forced amount
    spills into the general need.

    `trad_ordinary_cap` (nominal $, per path) activates bracket-filled
    decumulation: the combined traditional + HSA(65+) draw — both ordinary
    income — is held to this ceiling during the ordered walk, so spending
    above it spills to the next source (Roth) instead of climbing a bracket.
    Forced ordinary takes consume the cap first. If `need` still isn't met
    after the ordered walk, a fallback pass draws traditional then HSA
    uncapped (accepting the higher bracket) before the cash-buffer last
    resort — spending never fails just because Roth ran dry. `None` (the
    default) reproduces the strict-order behavior exactly.

    `access` says whose retirement money is penalty-free (default: one person at `age`).
    Money still locked is drawn only by a forced take or as the last resort, and that
    part pays the penalty.
    """
    P = state.n_paths
    if access is None:
        access = Access.at_age(age)
    roth_basis, roth_matured, roth_earnings = state.open_roth_parts(access)
    open_trad = state.open_trad(access)
    locked_trad = state.trad - open_trad if allow_early_trad else np.zeros(P)

    avail = {
        WithdrawalSource.cash: np.maximum(state.cash - cash_buffer_nominal, 0.0),
        WithdrawalSource.taxable: state.taxable.copy(),
        WithdrawalSource.roth_basis: roth_basis,
        WithdrawalSource.roth_matured_conversions: roth_matured,
        WithdrawalSource.trad: open_trad,
        WithdrawalSource.hsa: state.hsa.copy() if access.hsa else np.zeros(P),
        WithdrawalSource.roth_earnings: roth_earnings,
    }
    early_take = np.zeros(P)

    takes = {src: np.zeros(P) for src in avail}
    remaining = need.astype(float).copy()

    # Bracket-filled decumulation: traditional and HSA(65+) are both ordinary
    # income and share this per-year headroom; once spent, the ordered walk
    # routes further need to the next (Roth) source rather than overshooting.
    ORDINARY = (WithdrawalSource.trad, WithdrawalSource.hsa)
    ord_budget = None if trad_ordinary_cap is None else np.maximum(trad_ordinary_cap, 0.0).copy()

    if forced:
        for src, amount in forced.items():
            take = np.minimum(amount, avail[src])
            avail[src] -= take
            if src is WithdrawalSource.trad:
                early_take = np.minimum(amount - take, locked_trad)
                locked_trad = locked_trad - early_take
                take = take + early_take
            takes[src] += take
            remaining += amount - take  # unfillable forced amount -> general need
            if ord_budget is not None and src in ORDINARY:
                ord_budget = np.maximum(ord_budget - take, 0.0)  # forced ordinary uses headroom first

    for src in order:
        cap = avail[src]
        if ord_budget is not None and src in ORDINARY:
            cap = np.minimum(cap, ord_budget)
        take = np.minimum(remaining, cap)
        takes[src] += take
        avail[src] -= take
        remaining -= take
        if ord_budget is not None and src in ORDINARY:
            ord_budget = ord_budget - take

    # Bracket-filled fallback: if Roth couldn't cover the spending above the
    # ceiling, draw traditional then HSA uncapped (eating the higher bracket)
    # before touching the cash buffer — a funded year beats a smooth one.
    if trad_ordinary_cap is not None:
        for src in ORDINARY:
            take = np.minimum(remaining, avail[src])
            takes[src] += take
            avail[src] -= take
            remaining -= take

    # Pre-59.5 traditional withdrawals are not part of the normal bridge order:
    # they are a separate penalty-paying fallback controlled by the Last Resort
    # toggle.
    take = np.minimum(remaining, locked_trad)
    takes[WithdrawalSource.trad] += take
    early_take = early_take + take
    remaining -= take

    # Last resort: the cash buffer is an emergency reserve, not an untouchable
    # floor. If spending still isn't met after walking the full order, tap
    # whatever cash remains (the held-back buffer) before recording a shortfall
    # — in a year you'd otherwise go broke, you spend your emergency cash too.
    # This also lets the worst-case accessible balance fall to zero rather than
    # bottoming out at the buffer.
    buffer_left = np.maximum(state.cash - takes[WithdrawalSource.cash], 0.0)
    last_resort = np.minimum(remaining, buffer_left)
    takes[WithdrawalSource.cash] += last_resort
    remaining -= last_resort

    plan = WithdrawalPlan(takes=takes, shortfall=remaining)
    trad_take = takes[WithdrawalSource.trad]
    plan.ordinary_income = trad_take + takes[WithdrawalSource.hsa]
    gain_fraction = np.divide(
        np.maximum(state.taxable - state.taxable_basis, 0.0),
        state.taxable,
        out=np.zeros(P),
        where=state.taxable > 0,
    )
    plan.ltcg_income = takes[WithdrawalSource.taxable] * gain_fraction
    plan.penalty_base = early_take
    return plan


def _draw_partner_share(state: PortfolioState, plan: WithdrawalPlan, access: Access) -> None:
    """Take the partner's part of the traditional and Roth draws from their balances.
    Each draw is shared in proportion between the accounts it could come from."""
    if not state.trad_partner.any() and not state.roth_partner.any():
        return
    takes = plan.takes
    theirs = state.trad_partner
    open_trad = state.open_trad(access)
    early = plan.penalty_base
    drawn = (takes[WithdrawalSource.trad] - early) * _share(
        theirs if access.partner_trad else np.zeros(state.n_paths), open_trad)
    drawn = drawn + early * _share(
        np.zeros(state.n_paths) if access.partner_trad else theirs, state.trad - open_trad)
    state.trad_partner = np.clip(theirs - drawn, 0.0, state.trad - takes[WithdrawalSource.trad])

    share = _share(state.roth_partner, state.roth)
    earnings = takes[WithdrawalSource.roth_earnings]
    if access.your_roth != access.partner_roth:
        earnings_share = 1.0 if access.partner_roth else 0.0
    else:
        earnings_share = share
    other = takes[WithdrawalSource.roth_basis] + takes[WithdrawalSource.roth_matured_conversions]
    state.roth_partner = np.clip(
        state.roth_partner - share * other - earnings_share * earnings,
        0.0, np.maximum(state.roth - other - earnings, 0.0))


def apply_plan(state: PortfolioState, plan: WithdrawalPlan, access: Access) -> None:
    takes = plan.takes
    _draw_partner_share(state, plan, access)
    state.cash -= takes[WithdrawalSource.cash]

    taxable_take = takes[WithdrawalSource.taxable]
    basis_fraction = np.divide(
        state.taxable_basis, state.taxable,
        out=np.zeros(state.n_paths), where=state.taxable > 0,
    )
    state.taxable_basis -= taxable_take * np.minimum(basis_fraction, 1.0)
    state.taxable -= taxable_take

    basis_take = takes[WithdrawalSource.roth_basis]
    state.roth_contrib_basis -= basis_take
    state.roth -= basis_take

    conv_take = takes[WithdrawalSource.roth_matured_conversions]
    state.conv_total -= conv_take
    state.roth -= conv_take
    if not (access.your_roth and access.partner_roth):
        state.conv_matured = np.maximum(state.conv_matured - conv_take, 0.0)
    else:
        state.conv_matured = np.minimum(state.conv_matured, state.conv_total)

    state.trad -= takes[WithdrawalSource.trad]
    state.hsa -= takes[WithdrawalSource.hsa]
    state.roth -= takes[WithdrawalSource.roth_earnings]

    # numerical hygiene
    for arr in (state.taxable, state.taxable_basis, state.trad, state.trad_partner,
                state.roth, state.roth_partner,
                state.roth_contrib_basis, state.conv_total, state.conv_matured,
                state.hsa, state.cash):
        np.maximum(arr, 0.0, out=arr)
