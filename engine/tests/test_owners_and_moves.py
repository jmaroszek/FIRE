"""Whose account it is in a couple, and moving to another state."""

import numpy as np
import pytest

from fire_engine.accounts import Access, PortfolioState, apply_plan, plan_withdrawals
from fire_engine.engine import load_rmd_divisors, run
from fire_engine.metrics import annual_retirement_expenses
from fire_engine.scenario import (
    Account, AccountType, ConversionRule, ExpenseStream, Income, IRMAAConfig, Partner, Profile,
    Relocation, Scenario, SimSettings, WithdrawalSource, default_waterfall,
)

TRAD, ROTH = AccountType.trad_ira, AccountType.roth_ira


def couple(age, partner_age, accounts, spend=40_000, horizon=None, **fields) -> Scenario:
    s = Scenario(
        profile=Profile(birth_year=2027 - age, horizon_age=horizon or age + 12,
                        state_tax_rate=0.0),
        accounts=accounts, retirement_age=age,
        expense_streams=[ExpenseStream(name="Living", annual=spend)],
        sim=SimSettings(start_year=2027, n_paths=1), irmaa=IRMAAConfig(enabled=False),
        partner=Partner(enabled=True, birth_year=2027 - partner_age), **fields)
    s.inflation.mean = s.inflation.initial = 0.0
    s.market.mode, s.market.dividend_yield, s.market.bond_yield = "parametric", 0.0, 0.0
    for asset in (s.market.stocks, s.market.bonds, s.market.cash):
        asset.real_cagr = 0.0
    s.withdrawal_policy.cash_buffer = 0
    return s


def one(s):
    return run(s, deterministic=True)


def test_a_younger_partners_account_stays_locked_until_their_own_date():
    theirs = [Account(type=TRAD, balance=2_000_000, owner="partner")]
    r = one(couple(62, 55, theirs))
    assert (r.penalty_paid[0, :5] > 0).all() and not r.penalty_paid[0, 5:].any()
    assert not one(couple(62, 55, [Account(type=TRAD, balance=2_000_000)])).penalty_paid.any()


def test_an_older_partners_account_is_open_first():
    r = one(couple(55, 62, [Account(type=TRAD, balance=300_000),
                            Account(type=TRAD, balance=400_000, owner="partner")]))
    assert not r.penalty_paid.any()
    assert r.accessible["trad"][0, 0] < 400_000


def test_required_withdrawals_go_by_each_owner():
    s = couple(77, 60, [Account(type=TRAD, balance=265_000),
                        Account(type=TRAD, balance=1_000_000, owner="partner"),
                        Account(type=AccountType.cash, balance=2_000_000)])
    divisors = load_rmd_divisors()
    assert one(s).rmds[0, 0] == pytest.approx(265_000 / divisors[77])
    s = couple(60, 77, s.accounts)
    assert one(s).rmds[0, 0] == pytest.approx(1_000_000 / divisors[77])


def test_the_survivor_inherits_and_their_age_rules():
    s = couple(74, 55, [Account(type=TRAD, balance=2_000_000)])
    s.partner.first_death, s.partner.first_death_age = "you", 75
    r = one(s)
    assert r.rmds[0, 1] > 0 and not r.rmds[0, 2:].any()
    assert r.penalty_paid[0, 4] > 0  # 59, once the last required withdrawal is spent
    assert not r.penalty_paid[0, 5:].any()


def test_new_savings_belong_to_whoever_earned_them():
    s = couple(50, 40, [], spend=20_000)
    s.retirement_age = 60
    s.waterfall = default_waterfall()[-2:]  # 401(k), then brokerage
    pay = Income(gross_salary=100_000, real_growth=0.0, growth_mode="real", employer_match_pct=0.05)
    s.partner.income = pay
    r = one(s)
    at_60 = 10
    # everything saved in a 401(k) is the 50-year-old partner's
    assert r.pools["trad"][0, at_60] > 200_000
    assert r.accessible["trad"][0, at_60] == 0.0


def test_partner_balances_never_leave_their_bounds():
    rng = np.random.default_rng(1)
    s = couple(62, 55, [Account(type=TRAD, balance=50_000), Account(type=ROTH, balance=40_000,
                        roth_contribution_basis=10_000, roth_conversions={2025: 5_000}),
                        Account(type=TRAD, balance=70_000, owner="partner"),
                        Account(type=ROTH, balance=60_000, owner="partner",
                                roth_contribution_basis=20_000)])
    state = PortfolioState(s, 200)
    order = [WithdrawalSource.trad, WithdrawalSource.roth_basis,
             WithdrawalSource.roth_matured_conversions, WithdrawalSource.roth_earnings]
    access = Access(True, False, True, False, False)
    open_now = sum(state.accessible(access).values())
    # 50,000 + 30,000 + 5,000 x share + 40% of the 65,000 of earnings
    assert open_now == pytest.approx(50_000 + 30_000 + 0.4 * 5_000 + 0.4 * 65_000)
    for _ in range(6):
        before = state.total_net_worth()
        plan = plan_withdrawals(state, rng.uniform(0, 60_000, 200), 62, order,
                                np.zeros(200), True, access=access)
        taken = sum(plan.takes.values())
        apply_plan(state, plan, access)
        assert state.total_net_worth() == pytest.approx(before - taken)
        assert (state.trad_partner >= 0).all() and (state.trad_partner <= state.trad + 1e-6).all()
        assert (state.roth_partner >= 0).all() and (state.roth_partner <= state.roth + 1e-6).all()
        state.convert(rng.uniform(0, 5_000, 200), 0)


def test_owner_is_ignored_for_one_person():
    s = couple(62, 55, [Account(type=TRAD, balance=2_000_000, owner="partner")])
    s.partner.enabled = False
    assert not one(s).penalty_paid.any()


def test_same_age_couple_does_not_depend_on_the_owner():
    accounts = [Account(type=TRAD, balance=900_000), Account(type=ROTH, balance=300_000)]
    s = couple(55, 55, accounts, conversion_rule=ConversionRule(kind="fill_bracket"))
    split = s.model_copy(deep=True)
    for a in split.accounts:
        a.balance /= 2
    split.accounts += [a.model_copy(update={"owner": "partner"}) for a in split.accounts]
    assert one(split).net_worth == pytest.approx(one(s).net_worth)


# ---- moving

def moving(**move) -> Scenario:
    s = couple(60, 60, [Account(type=TRAD, balance=3_000_000)], spend=100_000)
    s.profile.state_tax_rate = 0.08
    s.relocations = [Relocation(start_age=63, **move)]
    return s


def test_a_move_changes_state_tax_and_prices():
    r = one(moving(state_tax_rate=0.0, spending_change=-0.2))
    assert r.expenses[0, 2:4] == pytest.approx([100_000, 80_000])
    assert r.effective_rate[0, 2] - r.effective_rate[0, 3] > 0.05
    cheaper = one(moving(spending_change=-0.2))
    assert cheaper.taxes_paid[0, 3] > r.taxes_paid[0, 3]  # the rate stays when not entered


def test_the_last_move_counts_and_later_costs_use_it():
    s = moving(state_tax_rate=0.0, spending_change=-0.2)
    s.relocations.append(Relocation(start_age=65, spending_change=0.1))
    assert s.state_tax_at(65) == (0.0, False)
    assert s.price_level_at(64) == pytest.approx(0.8)
    assert s.price_level_at(65) == pytest.approx(1.1)
    s.retirement_age = 65
    assert annual_retirement_expenses(s, 65) == pytest.approx(110_000)


def test_a_move_can_follow_the_retirement_age():
    s = moving(spending_change=-0.5)
    s.relocations[0].starts_at_retirement = True
    assert run(s, deterministic=True, retirement_age=61).expenses[0, :2] == pytest.approx(
        [100_000, 50_000])
