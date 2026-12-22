"""The ranked list of moves a person can make."""

import pytest

from fire_engine import example_scenario, metrics, run
from fire_engine.metrics.levers import _scale_spending, earliest_retirement
from fire_engine.sampling import sample_paths
from fire_engine.scenario import (
    Account, AccountType, Event, EventKind, ExpenseStream, Liability, RegimeOverrides, Scenario,
)


def plan(**changes) -> Scenario:
    s = example_scenario()
    s.sim.n_paths = 100
    s.profile.horizon_age = 75
    for name, value in changes.items():
        setattr(s, name, value)
    return s


def by_id(result: dict) -> dict:
    return {m["id"]: m for m in result["moves"]}


@pytest.mark.parametrize("guess", [None, 40, 50, 60])
def test_any_guess_finds_the_same_age(guess):
    s = plan()
    paths = sample_paths(s)
    age = earliest_retirement(s, paths, guess)
    assert age is not None
    assert run(s, paths=paths, retirement_age=age).success_rate >= s.sim.success_threshold
    assert run(s, paths=paths, retirement_age=age - 1).success_rate < s.sim.success_threshold


@pytest.mark.parametrize("guess", [None, 30, 69])
def test_no_age_works(guess):
    s = plan(accounts=[], retirement_age=65)
    s.income.gross_salary = 20_000
    assert earliest_retirement(s, sample_paths(s), guess) is None


def test_each_move_is_a_plan_that_gives_its_own_result():
    s = plan()
    result = metrics.levers(s, n_paths=100)
    paths = sample_paths(s, n_paths=100)
    assert result["base_success"] == run(s, paths=paths).success_rate
    for move in result["moves"]:
        edited = Scenario.model_validate(move["scenario"])
        assert run(edited, paths=paths).success_rate == pytest.approx(move["success"]), move["id"]
    assert by_id(result)["spend_less_now"]["delta"] > 0
    assert by_id(result)["work_longer"]["scenario"]["retirement_age"] == s.retirement_age + 1


def test_the_moves_are_the_same_however_they_are_shared_out():
    s = plan()
    base = metrics.standing(s, n_paths=100)
    parts = [metrics.try_moves(s, base, 100, i, 3) for i in range(3)]
    shared = metrics.ranked(base, [m for part in parts for m in part])
    assert shared == metrics.levers(s, n_paths=100)


def _mostly_locked(**changes) -> Scenario:
    """Plenty saved, nearly all of it in a 401(k)."""
    s = plan(retirement_age=60, accounts=[
        Account(type=AccountType.trad_401k, balance=2_500_000),
        Account(type=AccountType.cash, balance=60_000)], **changes)
    s.profile.birth_year = s.sim.start_year - 50
    s.income.gross_salary = 60_000
    s.expense_streams = [ExpenseStream(name="Living", annual=50_000)]
    s.conversion_rule.kind = "none"
    return s


def test_locked_savings_are_named_and_opening_them_is_a_move():
    s = _mostly_locked()
    result = metrics.levers(s, n_paths=100)
    assert result["locked_savings"] is True
    moves = by_id(result)
    assert moves["rule_of_55"]["earliest_age"] == 55 < result["base_earliest_age"]
    assert moves["sepp"]["scenario"]["withdrawal_policy"]["early_access"] == "sepp"
    s.accounts = [Account(type=AccountType.taxable, balance=300_000)]
    assert metrics.standing(s, n_paths=100)["locked_savings"] is False


def test_cutting_spending_only_touches_the_chosen_years():
    s = plan(expense_streams=[
        ExpenseStream(id="a", name="All life", annual=100),
        ExpenseStream(id="b", name="Before", annual=100, end_age=40),
        ExpenseStream(id="c", name="Health", annual=100, is_medical=True),
    ])
    _scale_spending(s, 0.9, 50, 75)
    assert [(e.name, e.annual, e.start_age, e.end_age) for e in s.expense_streams] == [
        ("All life", 100, 26, 49), ("All life", 90, 50, 75),
        ("Before", 100, None, 40), ("Health", 100, None, None)]
    assert len({e.id for e in s.expense_streams}) == 4


def test_a_raise_lifts_scheduled_salaries_too():
    s = plan()
    s.events.append(Event(kind=EventKind.regime_change, age=35,
                          overrides=RegimeOverrides(gross_salary=150_000)))
    edited = by_id(metrics.levers(s, n_paths=20))["earn_more"]["scenario"]
    assert edited["income"]["gross_salary"] == pytest.approx(121_000)
    assert edited["events"][-1]["overrides"]["gross_salary"] == pytest.approx(165_000)


def test_moves_fit_the_person():
    working = by_id(metrics.levers(plan(), n_paths=20))
    assert "pay_debt_faster" not in working  # no loans

    s = plan(liabilities=[
        Liability(name="Car", balance=9_000, interest_rate=0.05, annual_payment=3_000),
        Liability(name="Card", balance=4_000, interest_rate=0.22, annual_payment=2_000)])
    moves = by_id(metrics.levers(s, n_paths=20))
    assert moves["pay_debt_faster"]["scenario"]["liabilities"][1]["annual_payment"] == 3_000

    retired = plan(retirement_age=60)
    retired.profile.birth_year = retired.sim.start_year - 72
    result = metrics.levers(retired, n_paths=20)
    ids = set(by_id(result))
    assert "spend_less" in ids
    assert not ids & {"work_longer", "earn_more", "part_time", "claim_later", "spend_less_now"}
    assert result["base_earliest_age"] is None
