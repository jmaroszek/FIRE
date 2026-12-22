"""A plan as it will stand at a later age, still in today's dollars.

Used to ask what retirement at a later age costs. Moving the start year alone would
take out today's loans again, buy the same home twice, and restart growth that has
been compounding since today. Prices rise at the plan's assumed inflation. Account
balances are left alone, since the caller chooses them.
"""

from __future__ import annotations

from .engine import (
    _expand_housing_streams, _housing_schedule, _liability_schedule, _precompute_regimes,
)
from .family import college_fund_at
from .household import household, partner_earnings
from .scenario import Event, EventKind, ExpenseStream, Liability, RegimeOverrides, Scenario
from .social_security import covered_earnings_by_age


def aged_to(scenario: Scenario, age: int) -> Scenario:
    """The plan for someone who works from today until `age`."""
    years = age - scenario.start_age
    if years <= 0:
        return scenario
    prices = (1.0 + scenario.inflation.mean) ** years
    s = scenario.model_copy(deep=True)
    scenario = scenario.retiring_at(age)  # still working until then
    # Loans owed on a home bought by then are fixed contracts, like any other loan.
    owns_home = (scenario.housing.enabled
                 and (scenario.housing.owned
                      or max(scenario.housing.purchase_age, scenario.start_age) < age))
    if owns_home:
        _settle_home(scenario, s, years, prices)

    s.liabilities = [_aged_loan(loan, scenario, age, prices) for loan in s.liabilities]
    for stream in [*s.expense_streams, *s.medical_streams]:
        stream.annual *= (1.0 + stream.extra_inflation) ** years
        if not stream.inflates:
            stream.annual /= prices
    s.ltc.annual_cost *= (1.0 + s.ltc.extra_inflation) ** years
    s.college_savings.balance, s.college_savings.contributed = college_fund_at(scenario, years)
    s.housing.home_price *= (1.0 + s.housing.appreciation_real) ** years
    for income in s.income_streams:
        first = max(income.start_age if income.start_age is not None else scenario.start_age,
                    scenario.start_age)
        growth = income.effective_real_growth(scenario.inflation.mean)
        income.annual *= (1.0 + growth) ** max(age - first, 0)

    regimes = _precompute_regimes(scenario, age)
    record = covered_earnings_by_age(
        scenario, [r.salary_real + r.bonus_real for r in regimes])
    s.social_security.recorded_earnings = {a: v for a, v in record.items() if a < age}
    _age_partner(scenario, s, years)
    _keep_last_allocation(scenario, s, age)
    s.keep_tax_tables_of(scenario)
    s.sim.start_year = scenario.profile.birth_year + age
    return s


def _age_partner(scenario: Scenario, s: Scenario, years: int) -> None:
    """The partner grows older by birth year. Pay they still earn keeps its raises, and
    what they earned until then joins their Social Security record."""
    if not scenario.partner.enabled:
        return
    home = household(scenario, scenario.start_age + years)
    before = int(home.partner_ages[0]) + years
    s.partner.social_security.recorded_earnings = {
        a: v for a, v in partner_earnings(scenario, home).items() if a < before}
    growth = (1.0 + s.partner.income.effective_real_growth(scenario.inflation.mean)) ** years
    s.partner.income.gross_salary *= growth
    s.partner.income.bonus *= growth


def _aged_loan(loan: Liability, scenario: Scenario, age: int, prices: float) -> Liability:
    alone = scenario.model_copy(update={"liabilities": [loan]})
    _, balance = _liability_schedule(alone, scenario.n_years)
    started = loan.start_age is None or loan.start_age <= age
    left = balance[age - scenario.start_age] if started else loan.balance
    return loan.model_copy(update={
        "balance": float(left) / prices, "annual_payment": loan.annual_payment / prices,
        "start_age": None if started else loan.start_age})


def _settle_home(scenario: Scenario, s: Scenario, years: int, prices: float) -> None:
    """Replace a home already bought with what is left of it: running costs, the
    mortgage payments still due, and any later sale."""
    home = _housing_schedule(scenario, scenario.n_years)
    s.housing.enabled = False
    if home is None:
        return
    s.expense_streams = [
        stream.model_copy(deep=True)
        for stream in _expand_housing_streams(scenario).expense_streams]
    mean = scenario.inflation.mean
    owed = home.payment[years:]
    # Level stretches of the payment, so a rate reset keeps its new amount.
    first = 0
    for i in range(1, len(owed) + 1):
        if i < len(owed) and abs(owed[i] - owed[first]) < 1.0:
            continue
        if owed[first] > 0:
            s.expense_streams.append(ExpenseStream(
                # aged_to deflates fixed amounts, so this stays in future dollars
                name="Mortgage", annual=float(owed[first]), inflates=False, essential=True,
                start_age=scenario.start_age + years + first,
                end_age=scenario.start_age + years + i - 1))
        first = i
    if home.sale_t is not None and home.sale_t >= years and home.sale_proceeds > 0:
        s.events.append(Event(
            kind=EventKind.one_time_flow, name="Home Sale",
            age=scenario.start_age + home.sale_t, account=home.sale_account,
            amount=-home.sale_proceeds / (1.0 + mean) ** home.sale_t))  # negative = money in


def _keep_last_allocation(scenario: Scenario, s: Scenario, age: int) -> None:
    """A past allocation event would be dropped with its year, so carry its mix over."""
    changed = [ev for ev in scenario.events
               if ev.kind is EventKind.regime_change and ev.overrides
               and ev.overrides.allocation is not None
               and scenario.event_year_index(ev) < age - scenario.start_age]
    if not changed:
        return
    last = max(changed, key=scenario.event_year_index)
    when = scenario.start_age + scenario.event_year_index(last)
    if any(when < seg.start_age <= age for seg in scenario.allocation_schedule):
        return  # the glidepath has moved on since
    s.events.insert(0, Event(kind=EventKind.regime_change, age=age,
                             overrides=RegimeOverrides(allocation=last.overrides.allocation)))
