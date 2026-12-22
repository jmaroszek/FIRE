"""Spending, income and mixes tied to retirement follow the retirement age being tried."""

import numpy as np
import pytest

from fire_engine import example_scenario, run
from fire_engine import metrics as m
from fire_engine.aging import aged_to
from fire_engine.metrics.levers import _scale_spending
from fire_engine.sampling import sample_paths
from fire_engine.scenario import Allocation, AllocationSegment, ExpenseStream, IncomeStream

PATHS = 200


def tied_plan(retire: int = 50):
    s = example_scenario()
    s.sim.n_paths = PATHS
    s.retirement_age = retire
    s.expense_streams = [
        ExpenseStream(name="Living", annual=50_000, essential=True, end_age=retire - 1,
                      ends_at_retirement=True),
        ExpenseStream(name="Living", annual=38_000, essential=True, start_age=retire,
                      starts_at_retirement=True),
    ]
    s.income_streams = [IncomeStream(name="Part-time", annual=9_000, start_age=retire, end_age=70,
                                     starts_at_retirement=True)]
    s.allocation_schedule = [AllocationSegment(
        start_age=retire, starts_at_retirement=True,
        allocation=Allocation(stocks=0.5, bonds=0.5, cash=0.0))]
    return s


def test_trying_another_age_equals_planning_for_it():
    paths = sample_paths(tied_plan(), n_paths=PATHS)
    tried = run(tied_plan(50), paths=paths, retirement_age=56)
    planned = run(tied_plan(56), paths=paths)
    np.testing.assert_allclose(tried.net_worth, planned.net_worth)
    np.testing.assert_allclose(tried.expenses, planned.expenses)


def test_sweep_matches_separate_runs():
    s = tied_plan()
    ages = [45, 50, 55, 60]
    sweep = m.retirement_sweep(s, ages=ages, n_paths=PATHS)
    paths = sample_paths(s, n_paths=PATHS)
    for age in ages:
        assert sweep[age] == pytest.approx(run(tied_plan(age), paths=paths).success_rate)


def test_untied_ranges_stay_put():
    s = example_scenario()
    assert s.retiring_at(63) is s


def test_splitting_a_tied_stream_keeps_only_its_own_end():
    s = tied_plan()
    s.expense_streams = [ExpenseStream(name="Living", annual=100, start_age=50, starts_at_retirement=True)]
    _scale_spending(s, 0.9, 50, 69)
    first, later = s.expense_streams
    assert (first.starts_at_retirement, first.end_age) == (True, 69)
    assert not later.starts_at_retirement and later.start_age == 70


def test_coasting_keeps_working_ranges_until_the_coast_age():
    aged = aged_to(tied_plan(50), 60)
    first = run(aged, retirement_age=60).expenses[:, 0]
    assert first.mean() == pytest.approx(38_000 + 1_800 * 1.015 ** (60 - tied_plan().start_age), rel=0.05)
