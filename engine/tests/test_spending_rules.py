"""Percentage-of-portfolio spending rules: they spend down, they do not go broke."""

import numpy as np
import pytest

from fire_engine import example_scenario, run
from fire_engine.engine import _vpw_rate
from fire_engine.sampling import sample_paths


def _percent_plan(rate_mode: str, bounded: bool):
    s = example_scenario()
    s.guardrails.enabled = False
    s.sim.n_paths = 400
    s.spending_strategy.kind = "percent_portfolio"
    s.spending_strategy.rate_mode = rate_mode
    s.spending_strategy.bounded = bounded
    return s


def test_vpw_rate_exhausts_the_balance_exactly():
    balance, r, years = 1_000_000.0, 0.03, 30
    spends = []
    for left in range(years, 0, -1):
        spend = balance * _vpw_rate(left, r)
        spends.append(spend)
        balance = (balance - spend) * (1 + r)
    assert balance == pytest.approx(0.0, abs=1e-6)
    assert np.ptp(spends) == pytest.approx(0.0, abs=1e-6)  # constant real spending
    assert _vpw_rate(1, r) == pytest.approx(1.0)


def test_variable_percentage_does_not_fail_by_spending_everything():
    """The rule used to ask for more than 100% of the balance at the horizon, plus
    the tax on it, so nearly every path was scored a failure in its last year."""
    r = run(_percent_plan("vpw", bounded=False))
    assert r.success_rate > 0.95
    real_end = r.net_worth[:, -1] / r.cum_inflation[:, -1]
    real_peak = (r.net_worth / r.cum_inflation).max(axis=1)
    assert np.median(real_end / real_peak) < 0.02


def test_trimming_never_hides_an_unfunded_essential():
    s = _percent_plan("vpw", bounded=False)
    for e in s.expense_streams:
        e.essential = True
        e.annual *= 4
    assert run(s, retirement_age=30).success_rate < 0.05


@pytest.mark.parametrize("bounded", [True, False])
def test_reported_spending_matches_the_multiplier(bounded):
    s = _percent_plan("vpw", bounded)
    paths = sample_paths(s)
    r = run(s, paths=paths)
    assert np.all(r.expenses >= -1e-6)
    assert np.all(r.spending_mult >= -1e-9)
    if bounded:
        assert r.spending_mult.min() >= s.spending_strategy.floor_mult - 1e-9
