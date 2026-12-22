"""A job loss pauses pay; it does not undo the raises around it."""

import numpy as np
import pytest

from fire_engine import example_scenario, run
from fire_engine.metrics.stress import _pay_shares
from fire_engine.sampling import sample_paths
from fire_engine.scenario import Event, EventKind, IncomeStream, RegimeOverrides


def _wages(s, **kwargs) -> dict[int, float]:
    r = run(s, paths=sample_paths(s, n_paths=20), **kwargs)
    return dict(zip(r.ages.tolist(), np.median(r.wages / r.cum_inflation[:, :-1], axis=0)))


def test_pay_and_bonus_stop_then_return_where_they_would_have_been():
    s = example_scenario()
    s.income_streams = []
    s.events = [Event(kind=EventKind.regime_change, age=35,
                      overrides=RegimeOverrides(gross_salary=160_000))]
    normal, shocked = _wages(s), _wages(s, pay_shares=_pay_shares(40, 2))
    assert shocked[40] == shocked[41] == 0
    for age in (39, 42, 49):
        assert shocked[age] == pytest.approx(normal[age])


def test_part_of_a_year_loses_part_of_the_pay():
    assert _pay_shares(40, 1.25) == {40: 0.0, 41: 0.75}
    assert _pay_shares(40, 0.5) == {40: 0.5}


def test_a_side_job_from_before_the_plan_does_not_replace_the_earnings_record():
    s = example_scenario()
    s.profile.birth_year = 1986
    s.income_streams = []
    alone = run(s, paths=sample_paths(s, n_paths=2)).ss_estimated_monthly_at_fra
    s.income_streams = [IncomeStream(name="Side", annual=5_000, start_age=22, end_age=45,
                                     real_growth=0.0, growth_mode="real", ss_covered=True)]
    both = run(s, paths=sample_paths(s, n_paths=2)).ss_estimated_monthly_at_fra
    assert both >= alone


def test_no_hsa_contributions_from_65():
    s = example_scenario()
    s.retirement_age = 70
    r = run(s, paths=sample_paths(s, n_paths=2))
    paid = dict(zip(r.ages.tolist(), r.contrib_pools["hsa"][0]))
    assert paid[64] > 0
    assert paid[65] == paid[69] == 0
