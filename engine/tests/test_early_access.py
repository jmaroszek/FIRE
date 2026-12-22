"""Rule of 55 and 72(t) payments: traditional money before 59.5 without the penalty."""

import numpy as np
import pytest

from fire_engine import Scenario, run
from fire_engine.engine import sepp_payment_rate
from fire_engine.scenario import (
    Account, AccountType, ConversionRule, ExpenseStream, InflationModel, MarketModel, Profile,
    SimSettings, WithdrawalPolicy,
)


def _all_traditional(retire_at: int, **policy) -> Scenario:
    """Retired at `retire_at` in 2026 with only traditional money and flat markets."""
    flat = {"real_cagr": 0.0, "vol": 0.0}
    return Scenario(
        profile=Profile(birth_year=2026 - retire_at, horizon_age=66, state_tax_rate=0.0),
        accounts=[Account(type=AccountType.trad_401k, balance=2_000_000)],
        expense_streams=[ExpenseStream(name="Living", annual=60_000)],
        retirement_age=retire_at,
        market=MarketModel(mode="parametric", stocks=flat, bonds=flat, cash=flat,
                           dividend_yield=0.0, bond_yield=0.0, expense_ratio=0.0),
        inflation=InflationModel(mean=0.0, persistence=0.0, sigma=0.0, initial=0.0),
        sim=SimSettings(n_paths=1, start_year=2026),
        withdrawal_policy=WithdrawalPolicy(**policy),
        conversion_rule=ConversionRule(kind="none"),
    )


def test_locked_traditional_fails_without_an_early_route():
    r = run(_all_traditional(55))
    assert r.success_rate == 0.0
    assert r.penalty_paid[0, 0] > 0


def test_rule_of_55_opens_traditional_from_retirement():
    r = run(_all_traditional(55, early_access="rule_of_55"))
    assert r.success_rate == 1.0
    assert r.penalty_paid.sum() == 0.0
    assert r.accessible["trad"][0, 0] > 0


def test_rule_of_55_does_nothing_for_someone_who_left_at_54():
    r = run(_all_traditional(54, early_access="rule_of_55"))
    assert r.penalty_paid[0, 0] > 0
    assert r.penalty_paid[0, 1] > 0  # still locked at 55


def test_sepp_payment_matches_the_irs_formula():
    # age 50: 36.2 years at 5%
    assert sepp_payment_rate(50, 0.05) == pytest.approx(0.05 / (1 - 1.05 ** -36.2))
    assert 400_000 * sepp_payment_rate(50, 0.04) == pytest.approx(21_100, rel=0.01)


def test_sepp_pays_a_level_amount_until_59_and_a_half():
    s = _all_traditional(50, early_access="sepp", sepp_share=1.0)
    r = run(s)
    payment = 2_000_000 * sepp_payment_rate(50, 0.05)
    drawn = r.withdrawals["trad"][0]
    np.testing.assert_allclose(drawn[:10], payment)  # ages 50-59
    assert drawn[10] != pytest.approx(payment)
    assert r.penalty_paid.sum() == 0.0
    assert r.rmds.sum() == 0.0
    assert r.success_rate == 1.0


def test_sepp_runs_at_least_five_years():
    r = run(_all_traditional(58, early_access="sepp", sepp_share=0.5))
    payment = 1_000_000 * sepp_payment_rate(58, 0.05)
    assert (r.withdrawals["trad"][0, :5] >= payment - 1e-6).all()


def test_conversions_leave_enough_for_the_remaining_payments():
    s = _all_traditional(50, early_access="sepp", sepp_share=0.5,
                         allow_early_trad_with_penalty=False)
    s.conversion_rule = ConversionRule(kind="fixed", annual_amount=1_000_000, start_age=50)
    r = run(s)
    payment = 1_000_000 * sepp_payment_rate(50, 0.05)
    assert (r.withdrawals["trad"][0, :10] >= payment - 1e-6).all()


def test_nothing_but_the_payment_leaves_the_72t_account():
    s = _all_traditional(50, early_access="sepp", sepp_share=0.5,
                         allow_early_trad_with_penalty=False)
    s.conversion_rule = ConversionRule(kind="fixed", annual_amount=1_000_000, start_age=50)
    r = run(s)
    assert r.conversions[0, :10].sum() <= 1_000_000 + 1  # only the other half may convert


def test_the_72t_account_stays_closed_past_60_until_five_years_are_up():
    r = run(_all_traditional(58, early_access="sepp", sepp_share=1.0))
    payment = 2_000_000 * sepp_payment_rate(58, 0.05)
    assert r.withdrawals["trad"][0, :5] == pytest.approx(payment)
    assert r.withdrawals["trad"][0, 5] != pytest.approx(payment)
