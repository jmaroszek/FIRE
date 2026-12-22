"""Life-table odds and the actual-history test."""

import numpy as np
import pytest

from fire_engine import example_scenario, run
from fire_engine.metrics import chance_alive, history_test, longevity_odds
from fire_engine.sampling import historical_cohorts, load_historical


def test_chance_alive_starts_at_one_and_matches_the_table():
    alive = chance_alive("male", 65, np.array([65, 66, 120]))
    assert alive[0] == 1.0
    assert alive[1] == pytest.approx(1 - 0.016455)
    assert alive[2] < 1e-6


def test_women_outlive_men_and_the_average_sits_between():
    male, average, female = (chance_alive(t, 40, np.array([90]))[0]
                             for t in ("male", "average", "female"))
    assert male < average < female


def test_weighing_by_longevity_never_lowers_the_success_rate():
    s = example_scenario()
    s.sim.n_paths = 200
    s.retirement_age = 42  # early enough that some paths fail
    r = run(s)
    odds = longevity_odds(r)
    assert not r.fail.sum() == 0
    assert (1 - r.fail.any(axis=1).mean()) <= odds["money_outlasts_you"] < 1.0
    assert len(odds["alive"]) == len(r.ages)


def test_cohorts_follow_real_history_in_order():
    s = example_scenario()
    first_years, paths = historical_cohorts(s)
    hist = load_historical()
    n = len(hist["inflation"])
    assert len(first_years) == n - s.n_years + 1
    assert first_years[0] == 1871
    np.testing.assert_allclose(paths.inflation[3], hist["inflation"][3:3 + s.n_years])
    # the last cohort ends in the last year of data
    assert paths.inflation[-1, -1] == hist["inflation"][-1]


def test_history_test_labels_the_retirement_year():
    s = example_scenario()
    out = history_test(s)
    assert out["retirement_years"][0] == 1871 + s.retirement_age - s.start_age
    assert len(out["ending_real"]) == len(out["failed_age"]) == out["total"]
    assert out["survived"] <= out["total"]
