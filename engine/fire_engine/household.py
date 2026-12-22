"""Who is in the household each year, and the Social Security they are paid.

Everything here is worked out before the simulation, because none of it depends on
the markets. A plan for one person gives the same answers it did before couples existed.
"""

from __future__ import annotations

from dataclasses import dataclass

import numpy as np

from .constants import MEDICARE_AGE
from .family import CHILD_SURVIVOR_SHARE, family, family_maximum
from .scenario import SS_CLAIMING_FACTORS, Scenario
from .social_security import covered_earnings_by_age, earnings_record, estimate_monthly_at_fra, estimate_pia
from .taxes import FilingStatus, load_tax_tables

FULL_RETIREMENT_AGE = 67
LATEST_CLAIM = 70
EARLIEST_SURVIVOR_CLAIM = 60
# A survivor who claims at 60 gets 71.5% of the benefit, rising evenly to all of it at 67.
SURVIVOR_CUT_AT_60 = 0.285
# When the person who died had claimed early, the survivor gets no more than they were
# paid, or this share of their full benefit if that is larger (POMS RS 00615.320).
SURVIVOR_CAP = 0.825
SPOUSE_SHARE = 0.5
# A widowed parent keeps the joint tax rates for two more years (IRC 2(a)).
JOINT_RATES_AFTER_DEATH = 2


@dataclass(frozen=True)
class Household:
    """One entry per simulated year unless noted. Money is in today's dollars."""

    couple: bool
    partner_ages: np.ndarray
    you_alive: np.ndarray
    partner_alive: np.ndarray
    partner_salary: np.ndarray
    partner_bonus: np.ndarray
    partner_match_pct: float
    # Year index of the first death. The horizon when nobody dies first, and negative
    # when it happened before the plan starts.
    last_year_together: int

    def joint(self, t: int) -> bool:
        """Married filing jointly, including the year of the first death."""
        return self.couple and t <= self.last_year_together

    def widowed(self, t: int) -> bool:
        return self.couple and t > self.last_year_together

    def filing_status(self, t: int, dependents: int) -> FilingStatus:
        if self.joint(t):
            return "joint"
        if dependents == 0:
            return "single"
        recent = self.couple and t <= self.last_year_together + JOINT_RATES_AFTER_DEATH
        return "surviving_spouse" if recent and self.last_year_together >= 0 else "head_of_household"

    def ages_alive(self, t: int, age: int) -> list[int]:
        """Age of each person alive in year `t`; `age` is the main person's."""
        out = [age] if self.you_alive[t] else []
        if self.partner_alive[t]:
            out.append(int(self.partner_ages[t]))
        return out

    def on_medicare(self, t: int, age: int, from_age: int = MEDICARE_AGE) -> int:
        return sum(a >= from_age for a in self.ages_alive(t, age))


def household(scenario: Scenario, retirement_age: int) -> Household:
    T, p = scenario.n_years, scenario.partner
    years = np.arange(T)
    zeros, everyone, nobody = np.zeros(T), np.ones(T, dtype=bool), np.zeros(T, dtype=bool)
    if not p.enabled:
        return Household(False, zeros.astype(int), everyone, nobody, zeros, zeros, 0.0, T)

    age_now = scenario.sim.start_year - p.birth_year
    ages = age_now + years
    last = T
    if p.first_death != "none":
        dies_from = scenario.start_age if p.first_death == "you" else age_now
        last = p.first_death_age - dies_from
    you_alive = everyone if p.first_death != "you" else years <= last
    partner_alive = everyone if p.first_death != "partner" else years <= last

    retire_t = max((p.retirement_age - age_now) if p.retirement_age is not None
                   else retirement_age - scenario.start_age, 0)
    working = partner_alive & (years < retire_t)
    growth = (1.0 + p.income.effective_real_growth(scenario.inflation.mean)) ** years
    return Household(
        couple=True, partner_ages=ages, you_alive=you_alive, partner_alive=partner_alive,
        partner_salary=p.income.gross_salary * growth * working,
        partner_bonus=p.income.bonus * growth * working,
        partner_match_pct=p.income.employer_match_pct,
        last_year_together=last)


def partner_earnings(scenario: Scenario, home: Household) -> dict[int, float]:
    """The partner's covered earnings by their own age."""
    return earnings_record(scenario.partner.social_security, int(home.partner_ages[0]),
                           (home.partner_salary + home.partner_bonus).tolist())


@dataclass(frozen=True)
class Benefits:
    """Yearly Social Security in today's dollars, after any assumed cut."""

    yours: np.ndarray
    partners: np.ndarray
    your_estimate: float  # monthly at full retirement age, from the plan's earnings
    partner_estimate: float
    childrens: np.ndarray  # after a parent's death; not taxed on the parent's return

    @property
    def total(self) -> np.ndarray:
        return self.yours + self.partners


def _own_factor(age: int) -> float:
    return SS_CLAIMING_FACTORS.get(age, 1.0)


def _spouse_factor(age: int) -> float:
    """Reduction for a spousal benefit that starts before full retirement age: 25/36 of
    a percent a month for three years, then 5/12. Waiting past 67 adds nothing."""
    months = max(FULL_RETIREMENT_AGE - age, 0) * 12
    return 1.0 - min(months, 36) * 25 / 3600 - max(months - 36, 0) * 5 / 1200


def _survivor_share(claimed_at: int | None, died_at: int, survivor_starts: int) -> float:
    """Survivor benefit as a share of the full benefit of the person who died."""
    cut = SURVIVOR_CUT_AT_60 * max(FULL_RETIREMENT_AGE - survivor_starts, 0) / (
        FULL_RETIREMENT_AGE - EARLIEST_SURVIVOR_CLAIM)
    if claimed_at is not None and claimed_at < FULL_RETIREMENT_AGE:
        return min(1.0 - cut, max(_own_factor(claimed_at), SURVIVOR_CAP))
    # Credits for waiting past 67 pass on, whether or not the wait was over.
    waited_to = min(died_at if claimed_at is None else claimed_at, LATEST_CLAIM)
    return (1.0 - cut) * (_own_factor(waited_to) if waited_to > FULL_RETIREMENT_AGE else 1.0)


def _top_up(full: float, claimed_at: int, other_full: float) -> float:
    """Monthly spousal top-up before any early-claiming cut. Credits a spouse earned by
    waiting past 67 come out of it (POMS RS 00615.694)."""
    own = full * max(_own_factor(claimed_at), 1.0)
    return max(SPOUSE_SHARE * other_full - own, 0.0)


def _claims_survivor_at(age: int, own_claim: int) -> int:
    """The survivor claims when they claim their own benefit, or at full retirement
    age if that comes first, but never before 60."""
    return max(age, min(own_claim, FULL_RETIREMENT_AGE), EARLIEST_SURVIVOR_CLAIM)


def social_security(scenario: Scenario, home: Household, salary_real: list[float]) -> Benefits:
    ss = scenario.social_security
    your_estimate = estimate_pia(scenario, salary_real)
    your_full = your_estimate if ss.benefit_mode == "estimated" else ss.monthly_at_fra
    T = scenario.n_years
    ages = scenario.start_age + np.arange(T)
    yearly = 12 * ss.haircut
    yours = np.where(ages >= ss.claiming_age,
                     your_full * 12 * _own_factor(ss.claiming_age) * ss.haircut, 0.0)
    if not home.couple:
        return Benefits(yours, np.zeros(T), your_estimate, 0.0, np.zeros(T))

    ps = scenario.partner.social_security
    partner_estimate = estimate_monthly_at_fra(
        partner_earnings(scenario, home), load_tax_tables(scenario.tables_year))
    partner_full = partner_estimate if ps.benefit_mode == "estimated" else ps.monthly_at_fra
    p_ages = home.partner_ages
    partners = np.where(p_ages >= ps.claiming_age,
                        partner_full * _own_factor(ps.claiming_age) * yearly, 0.0)

    # A spouse is topped up to half the other's full benefit once both have claimed.
    both = (ages >= ss.claiming_age) & (p_ages >= ps.claiming_age)
    if both.any():
        t = int(both.argmax())
        yours = yours + both * yearly * _spouse_factor(int(ages[t])) * _top_up(
            your_full, ss.claiming_age, partner_full)
        partners = partners + both * yearly * _spouse_factor(int(p_ages[t])) * _top_up(
            partner_full, ps.claiming_age, your_full)

    childrens = np.zeros(T)
    last = home.last_year_together
    if last < T:
        you_die = not home.you_alive[-1]
        dead = (your_full, ss.claiming_age, ages) if you_die else (
            partner_full, ps.claiming_age, p_ages)
        left = ((partner_full, ps.claiming_age, p_ages) if you_die
                else (your_full, ss.claiming_age, ages))
        died_at = int(dead[2][0]) + last
        dead_full, dead_ss = dead[0], ss if you_die else ps
        if dead_ss.benefit_mode == "estimated":
            record = (covered_earnings_by_age(scenario, salary_real) if you_die
                      else partner_earnings(scenario, home))
            dead_full = estimate_monthly_at_fra(
                {a: v for a, v in record.items() if a <= died_at},
                load_tax_tables(scenario.tables_year), died_at)
        after = np.arange(T) > last
        start = _claims_survivor_at(int(left[2][0]) + last + 1, left[1])
        share = _survivor_share(dead[1] if died_at >= dead[1] else None, died_at, start)
        own_only = np.where(left[2] >= left[1], left[0] * _own_factor(left[1]) * yearly, 0.0)
        survivor = np.where(left[2] >= start, dead_full * share * yearly, 0.0)
        kept = np.maximum(own_only, survivor)
        yours = np.where(after, 0.0 if you_die else kept, yours)
        partners = np.where(after, kept if you_die else 0.0, partners)
        # What the survivor and the children are paid on this record shares one family
        # limit. The survivor's own benefit is outside it (20 CFR 404.403).
        limit = 12 * family_maximum(dead_full, load_tax_tables(scenario.tables_year))
        # A child born after the year that follows a death is not the dead parent's.
        theirs = scenario.model_copy(update={"children": [
            c for c in scenario.children if c.birth_year <= scenario.sim.start_year + last + 1]})
        wanted = CHILD_SURVIVOR_SHARE * 12 * dead_full * family(theirs).minors
        room = np.maximum(limit * ss.haircut - np.maximum(survivor - own_only, 0.0), 0.0)
        childrens = np.where(after, np.minimum(wanted * ss.haircut, room), 0.0)
    return Benefits(yours, partners, your_estimate, partner_estimate, childrens)
