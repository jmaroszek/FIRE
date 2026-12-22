"""Moving a plan to a later age must not change the years that are left."""

import numpy as np
import pytest

from fire_engine import example_scenario, metrics, run
from fire_engine.aging import aged_to
from fire_engine.sampling import sample_paths
from fire_engine.scenario import (
    Allocation, Event, EventKind, ExpenseStream, Liability, RegimeOverrides, Scenario,
)

AGE = 60


def plan(**changes) -> Scenario:
    s = example_scenario()
    s.guardrails.enabled = False
    for name, value in changes.items():
        setattr(s, name, value)
    return s


def _real(result, values: np.ndarray) -> np.ndarray:
    return (values / result.cum_inflation[:, :values.shape[1]])[0]


def assert_same_years_left(s: Scenario, tolerance: float = 1.0) -> None:
    before = run(s, paths=sample_paths(s, deterministic=True), retirement_age=AGE)
    aged = aged_to(s, AGE)
    after = run(aged, paths=sample_paths(aged, deterministic=True), retirement_age=AGE)
    passed = AGE - s.start_age
    np.testing.assert_allclose(
        _real(after, after.expenses), _real(before, before.expenses)[passed:], atol=tolerance)
    np.testing.assert_allclose(
        _real(after, after.wages), _real(before, before.wages)[passed:], atol=tolerance)
    np.testing.assert_allclose(
        _real(after, after.ss_income), _real(before, before.ss_income)[passed:], atol=tolerance)


@pytest.mark.parametrize("changes", [
    {},
    {"liabilities": [Liability(name="Paid", balance=30_000, interest_rate=0.05, annual_payment=7_000),
                     Liability(name="Long", balance=300_000, interest_rate=0.04, annual_payment=14_000),
                     Liability(name="Later", balance=20_000, interest_rate=0.05,
                               annual_payment=5_000, start_age=65)]},
    {"expense_streams": [
        ExpenseStream(name="Fast", annual=30_000, extra_inflation=0.02),
        ExpenseStream(name="Fixed", annual=9_000, inflates=False),
        ExpenseStream(name="Later", annual=5_000, start_age=70, extra_inflation=0.01)]},
], ids=["example", "loans", "spending"])
def test_the_years_left_are_unchanged(changes):
    assert_same_years_left(plan(**changes))


@pytest.mark.parametrize("sale_age", [None, 58, 75])
@pytest.mark.parametrize("loan_type", ["fixed", "arm"])
def test_a_home_already_bought_is_not_bought_again(sale_age, loan_type):
    s = plan()
    s.housing.enabled = True
    s.housing.purchase_age = 40
    s.housing.appreciation_real = 0.01
    s.housing.loan_type = loan_type
    s.housing.sale_age = sale_age
    assert_same_years_left(s)


def test_a_later_home_sale_brings_money_in():
    s = plan()
    s.housing.enabled = True
    s.housing.purchase_age, s.housing.sale_age = 45, 70
    aged = aged_to(s, AGE)
    kept = aged.model_copy(deep=True)
    kept.events = [ev for ev in kept.events if ev.name != "Home Sale"]
    sold, unsold = (
        run(x, paths=sample_paths(x, deterministic=True), retirement_age=AGE) for x in (aged, kept))
    gain = ((sold.net_worth - unsold.net_worth) / sold.cum_inflation)[0]
    assert gain[70 - AGE] == 0
    assert gain[71 - AGE] > 200_000


def test_a_home_bought_later_costs_the_same():
    s = plan()
    s.housing.enabled = True
    s.housing.purchase_age = 64
    s.housing.appreciation_real = 0.01
    assert_same_years_left(s)


def test_a_past_allocation_change_still_applies():
    s = plan(allocation_schedule=[])
    s.events = [Event(kind=EventKind.regime_change, age=50, overrides=RegimeOverrides(
        allocation=Allocation(stocks=0.4, bonds=0.6, cash=0.0)))]
    aged = aged_to(s, AGE)
    assert aged.events[0].overrides.allocation.stocks == 0.4
    assert aged.events[0].age == AGE


def test_a_loan_repaid_before_the_coast_age_does_not_raise_the_coast_number():
    s = plan()
    clear = metrics.coast_fire(s, n_paths=100)["coast_number"]
    s.liabilities = [Liability(name="Car", balance=30_000, interest_rate=0.05, annual_payment=7_000)]
    assert metrics.coast_fire(s, n_paths=100)["coast_number"] == clear


def test_today_is_left_alone():
    s = plan()
    assert aged_to(s, s.start_age) is s
