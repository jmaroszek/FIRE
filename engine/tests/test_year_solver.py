"""The annual tax / withdrawal / conversion loop settles to a real solution."""

import numpy as np
import pytest

from fire_engine import example_scenario, run, year_solver
from fire_engine.taxes import bracket_tax, load_tax_tables, ltcg_stacked_tax


def _small(**updates):
    s = example_scenario().model_copy(deep=True)
    s.sim.n_paths = 300
    return s.model_copy(update=updates)


def test_taxes_are_solved_to_about_a_dollar(monkeypatch):
    normal = run(_small())
    monkeypatch.setattr(year_solver, "TOLERANCE", 1e-6)
    monkeypatch.setattr(year_solver, "MAX_ITERATIONS", 300)
    exact = run(_small())
    error = np.abs(normal.taxes_paid - exact.taxes_paid) / exact.cum_inflation[:, :-1]
    # a tiny error one year moves later balances slightly, so allow a few dollars
    assert np.percentile(error, 99) < 5.0
    assert np.percentile(error, 99.9) < 25.0
    assert normal.success_rate == pytest.approx(exact.success_rate)


def test_setting_settled_paths_aside_does_not_change_results(monkeypatch):
    compacted = run(_small())
    monkeypatch.setattr(year_solver, "COMPACT_BELOW", 0.0)  # keep every path iterating
    whole = run(_small())
    np.testing.assert_allclose(compacted.net_worth, whole.net_worth, rtol=1e-3, atol=50.0)
    assert compacted.success_rate == pytest.approx(whole.success_rate)


def test_interpolated_brackets_match_hand_sums():
    tables = load_tax_tables(2026)
    income = np.array([0.0, 5_000.0, 60_000.0, 5_000_000.0])
    expected = []
    for x in income:
        lower, total = 0.0, 0.0
        for top, rate in zip(tables.ordinary_thresholds, tables.ordinary_rates):
            total += rate * max(min(x, top * 1.5) - lower, 0.0)
            lower = top * 1.5
        expected.append(total)
    got = bracket_tax(income, tables.ordinary_thresholds, tables.ordinary_rates, 1.5)
    np.testing.assert_allclose(got, expected, atol=1e-6)
    # gains starting inside the 0% band and ending in the 15% band
    zero_top = tables.ltcg_thresholds[0]
    gain_tax = ltcg_stacked_tax(np.array([zero_top - 10_000.0]), np.array([30_000.0]), tables, 1.0)
    assert gain_tax[0] == pytest.approx(0.15 * 20_000.0)
