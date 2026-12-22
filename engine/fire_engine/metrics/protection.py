"""What the people who depend on a paycheck would need if it stopped for good.

Life cover: a lump sum, paid at a death this year, that keeps the plan as safe as it is.
Income cover: a yearly amount, paid until the retirement date, that does the same if
someone can never work again.
"""

from __future__ import annotations

from collections.abc import Callable

import numpy as np

from ..engine import run
from ..family import family
from ..household import household
from ..sampling import MarketPaths, sample_paths
from ..scenario import Event, EventKind, IncomeStream, Scenario, require_runnable

LIFE_STEP = 25_000.0
INCOME_STEP = 1_000.0
MOST_LIFE_COVER = 20_000_000.0
# Below this the plan needs fixing first, and keeping it as it is would mean nothing.
WORTH_KEEPING = 0.5


def _smallest(enough: Callable[[float], bool], step: float, limit: float) -> float | None:
    """The smallest multiple of `step` that is enough, or None if `limit` is not."""
    if enough(0.0):
        return 0.0
    lo, hi = 0, 8
    while not enough(hi * step):
        lo, hi = hi, hi * 2
        if hi * step > 2 * limit:
            return None
    while hi - lo > 1:
        mid = (lo + hi) // 2
        lo, hi = (lo, mid) if enough(mid * step) else (mid, hi)
    return hi * step


def _without_your_side_work(s: Scenario) -> None:
    """Pay marked as your own wages stops with you. Rent and pensions go on."""
    s.income_streams = [
        i.model_copy(update={"end_age": s.start_age, "ends_at_retirement": False})
        if i.ss_covered and (i.end_age is None or i.end_age > s.start_age) else i
        for i in s.income_streams
        if not (i.ss_covered and i.start_age is not None and i.start_age > s.start_age)]


def _children_after_a_death(s: Scenario) -> None:
    """A child planned for later is not born after a death at the end of this year. One
    due next year may already be on the way."""
    s.children = [c for c in s.children if c.birth_year <= s.sim.start_year + 1]


def _after_death(scenario: Scenario, who: str) -> Scenario:
    """`who` dies at the end of this year."""
    s = scenario.model_copy(deep=True)
    _children_after_a_death(s)
    s.partner.first_death = who
    s.partner.first_death_age = s.start_age if who == "you" else _partner_age(s)
    if who == "you":
        _without_your_side_work(s)
    return s


def _partner_age(s: Scenario) -> int:
    return s.sim.start_year - s.partner.birth_year


def _with_payout(s: Scenario, amount: float) -> Scenario:
    return s.model_copy(update={"events": [*s.events, Event(
        kind=EventKind.one_time_flow, name="Life insurance", age=s.start_age + 1,
        amount=-amount)]})


def _life_for_children(scenario: Scenario) -> dict | None:
    """For one parent there is no plan left to test, only children to raise: what they
    still cost, less what there is. Nobody depends on this pay when there are none."""
    scenario = scenario.model_copy(deep=True)
    _children_after_a_death(scenario)
    if not scenario.children:
        return None
    kids = family(scenario)
    left = float((kids.upbringing + kids.college)[1:].sum())
    have = sum(a.balance for a in scenario.accounts) + scenario.college_savings.balance
    have -= sum(loan.balance for loan in scenario.liabilities)
    gap = max(left - max(have, 0.0), 0.0)
    return {"cover": float(np.ceil(gap / LIFE_STEP) * LIFE_STEP), "success_without": None}


def _stops_working(scenario: Scenario, who: str) -> tuple[Scenario, int | None]:
    """The plan, and the age your own pay ends early, if `who` stops after this year."""
    s = scenario.model_copy(deep=True)
    if who == "partner":
        s.partner.retirement_age = _partner_age(s) + 1
        return s, None
    _without_your_side_work(s)
    return s, s.start_age + 1


def _with_benefit(s: Scenario, amount: float, until_age: int) -> Scenario:
    return s.model_copy(update={"income_streams": [*s.income_streams, IncomeStream(
        name="Disability benefit", annual=amount, start_age=s.start_age + 1, end_age=until_age,
        real_growth=0.0, growth_mode="real")]})


def protection(scenario: Scenario, n_paths: int = 500) -> dict:
    """For each person who works: the cover that keeps the plan where it is, or None
    when nothing would. `people` is empty once nobody works. A plan too weak to keep
    gets no answer, except what one parent's children would need."""
    require_runnable(scenario)
    paths = sample_paths(scenario, n_paths=n_paths)
    base = run(scenario, paths=paths).success_rate
    target = min(base, scenario.sim.success_threshold)
    answer = {"base_success": base, "target": target,
              "plan_too_weak": bool(target < WORTH_KEEPING), "people": []}
    home = household(scenario, scenario.retirement_age)
    pay = {"you": scenario.income.gross_salary + scenario.income.bonus
           if scenario.retirement_age > scenario.start_age + 1 else 0.0,
           "partner": float(home.partner_salary[0] + home.partner_bonus[0])}
    for who in ("you", "partner"):
        if pay[who] > 0 and (who == "you" or home.couple):
            answer["people"].append(
                {"who": who, "pay": pay[who],
                 "life": (_life(scenario, who, paths, target) if home.couple
                          else _life_for_children(scenario)),
                 "work": _work(scenario, who, paths, target, pay[who])})
    return answer


def _life(scenario: Scenario, who: str, paths: MarketPaths, target: float) -> dict | None:
    if target < WORTH_KEEPING:
        return None
    s = _after_death(scenario, who)
    without = run(s, paths=paths).success_rate
    cover = _smallest(lambda amount: run(
        _with_payout(s, amount), paths=paths).success_rate >= target, LIFE_STEP, MOST_LIFE_COVER)
    return {"cover": cover, "success_without": without}


def _work(scenario: Scenario, who: str, paths: MarketPaths, target: float,
          pay: float) -> dict | None:
    if target < WORTH_KEEPING:
        return None
    s, ends = _stops_working(scenario, who)
    last = scenario.retirement_age - 1
    if who == "partner" and scenario.partner.retirement_age is not None:
        last = scenario.partner.retirement_age - 1 + scenario.start_age - _partner_age(scenario)
    without = run(s, paths=paths, pay_ends_at=ends).success_rate
    income = _smallest(lambda amount: run(
        _with_benefit(s, amount, last), paths=paths, pay_ends_at=ends).success_rate >= target,
        INCOME_STEP, 2 * pay)
    return {"income": income, "success_without": without}
