"""Children: costs, tax credits, filing status, the college fund and survivor benefits."""

import numpy as np
import pytest

from fire_engine import taxes
from fire_engine.aging import aged_to
from fire_engine.engine import run
from fire_engine.family import college_fund_at, family, family_maximum
from fire_engine.metrics import summarize
from fire_engine.household import household, social_security
from fire_engine.scenario import (
    ACAConfig, Account, AccountType, Child, CollegeSavings, ExpenseStream, Income,
    IRMAAConfig, Partner, Profile, Scenario, SimSettings, SocialSecurity, default_waterfall,
)
from fire_engine.taxes import Dependents


def parent(age=35, salary=0.0, retire=60, savings=2_000_000, horizon=80, **fields) -> Scenario:
    """No inflation, no raises and nothing invested, so every figure can be checked by hand."""
    s = Scenario(
        profile=Profile(birth_year=2027 - age, horizon_age=horizon, state_tax_rate=0.0),
        accounts=[Account(type=AccountType.cash, balance=savings)],
        income=Income(gross_salary=salary, real_growth=0.0, growth_mode="real"),
        retirement_age=retire,
        expense_streams=[ExpenseStream(name="Living", annual=40_000)],
        sim=SimSettings(start_year=2027, n_paths=1), irmaa=IRMAAConfig(enabled=False), **fields)
    s.inflation.mean = s.inflation.initial = 0.0
    s.market.mode, s.market.dividend_yield, s.market.bond_yield = "parametric", 0.0, 0.0
    for asset in (s.market.stocks, s.market.bonds, s.market.cash):
        asset.real_cagr = 0.0
    return s


def one(s: Scenario):
    return run(s, deterministic=True)


def credit(tax, magi, earned, young, older=0, status="single"):
    return taxes.child_credit(np.array([float(tax)]), np.array([float(magi)]),
                              np.array([float(earned)]), Dependents(young, older),
                              taxes.load_tax_tables(2027, status), 1.0)[0]


def test_child_credit_by_hand():
    assert credit(10_000, 90_000, 90_000, 2) == pytest.approx(4_600)
    assert credit(10_000, 90_000, 90_000, 1, 1) == pytest.approx(2_800)
    # 20,000 over the 200,000 line costs 5% of it; a couple is still under theirs
    assert credit(40_000, 220_000, 220_000, 1) == pytest.approx(2_300 - 1_000)
    assert credit(40_000, 220_000, 220_000, 1, status="joint") == pytest.approx(2_300)
    # no tax owed: paid out up to 1,800 a child, and 15% of pay above 2,500
    assert credit(0, 20_000, 20_000, 1) == pytest.approx(1_800)
    assert credit(0, 8_500, 8_500, 1) == pytest.approx(900)
    assert credit(0, 30_000, 0, 1) == 0.0  # retired: no pay, nothing to refund
    assert credit(0, 30_000, 30_000, 0, 1) == 0.0  # the smaller credit is never paid out


def test_costs_start_and_stop_with_the_child():
    s = parent(children=[Child(birth_year=2029, annual_cost=10_000, childcare_annual=12_000,
                               college_annual=25_000)])
    spent = one(s).expenses[0]
    assert spent[1] == pytest.approx(40_000)  # not born yet
    assert spent[2] == spent[6] == pytest.approx(62_000)  # ages 0 to 4
    assert spent[7] == spent[19] == pytest.approx(50_000)  # 5 to 17
    assert spent[20] == spent[23] == pytest.approx(65_000)  # college, 18 to 21
    assert spent[24] == pytest.approx(40_000)


def test_one_parent_files_as_head_of_household_until_the_child_is_grown():
    s = parent(salary=100_000, children=[Child(birth_year=2017)])
    s.waterfall = [w for w in default_waterfall() if w.account is AccountType.taxable]
    r = one(s)
    payroll = 7_650
    # 75,075 taxable: 18,250 at 10%, 51,400 at 12%, 5,425 at 22%
    owed = 1_825 + 6_168 + 1_193.5
    assert r.taxes_paid[0, 0] == pytest.approx(owed + payroll - 2_300, abs=3)
    assert r.taxes_paid[0, 7] == pytest.approx(owed + payroll - 500, abs=3)  # 17
    # 83,400 taxable, single
    single = 1_280 + 4_707 + 0.22 * (83_400 - 52_025)
    assert r.taxes_paid[0, 9] == pytest.approx(single + payroll, abs=3)  # 19


def test_a_student_is_a_dependent_through_college():
    kids = family(parent(children=[Child(birth_year=2009, college_annual=1.0)]))
    assert kids.dependents[:5].tolist() == [1, 1, 1, 1, 0]
    assert family(parent(children=[Child(birth_year=2009)])).dependents[:2].tolist() == [1, 0]


def test_college_fund_pays_first_then_closes():
    s = parent(savings=500_000, retire=36, horizon=60, children=[
        Child(birth_year=2010, college_annual=20_000, college_years=2)],
        college_savings=CollegeSavings(balance=50_000, contributed=30_000))
    r = one(s)
    assert r.college_fund[0, :4] == pytest.approx([50_000, 50_000, 30_000, 10_000])
    assert r.college_unfunded.sum() == 0.0
    # 10,000 is left with 40% of gain in it: a 10% penalty, and income tax if any is owed
    assert r.college_fund[0, 4] == 0.0
    assert r.pools["taxable"][0, 4] == pytest.approx(10_000)
    # accounts pay for living costs, the penalty and nothing else
    paid = r.net_worth[0, 0] - r.net_worth[0, 4]
    assert paid == pytest.approx(4 * 40_000 - 10_000 + 400, abs=2)


def test_college_fund_that_runs_short_draws_on_savings():
    s = parent(retire=36, children=[Child(birth_year=2009, college_annual=20_000)],
               college_savings=CollegeSavings(balance=30_000))
    r = one(s)
    assert r.college_unfunded[0, :4] == pytest.approx([0, 10_000, 20_000, 20_000])
    assert r.net_worth[0, 0] - r.net_worth[0, 2] == pytest.approx(90_000)
    college = summarize(r)["college"]
    assert college["covered"] == pytest.approx(30 / 80)
    assert college["fund_real"][:3] == pytest.approx([30_000, 10_000, 0])
    s.college_savings = CollegeSavings()
    assert summarize(one(s))["college"] is None


def test_saving_for_college_stops_at_retirement_or_college():
    kids = [Child(birth_year=2020, college_annual=20_000)]
    saving = CollegeSavings(annual_contribution=5_000)
    working = one(parent(salary=100_000, children=kids, college_savings=saving))
    assert working.contrib_pools["college"][0].sum() == pytest.approx(11 * 5_000)
    retired = one(parent(salary=100_000, retire=38, children=kids, college_savings=saving))
    assert retired.contrib_pools["college"][0].sum() == pytest.approx(3 * 5_000)


def test_college_fund_moves_out_of_stocks():
    kids = family(parent(children=[Child(birth_year=2027, college_annual=1.0)]))
    assert kids.college_stocks(0) == pytest.approx(0.90)
    assert kids.college_stocks(8) == pytest.approx(0.60)
    assert kids.college_stocks(18) == pytest.approx(0.10)


def test_college_fund_carried_to_a_later_age():
    s = parent(children=[Child(birth_year=2020, college_annual=20_000)],
               college_savings=CollegeSavings(balance=10_000, annual_contribution=1_000))
    assert college_fund_at(s, 5) == pytest.approx((15_000, 15_000))
    later = aged_to(s, 40)
    assert later.college_savings.balance == pytest.approx(15_000)
    assert family(later).college.tolist() == family(s).college[5:].tolist()
    assert college_fund_at(s, 20) == (0.0, 0.0)


def test_children_raise_the_poverty_line_for_health_subsidies():
    s = parent(age=50, retire=50, children=[Child(birth_year=2017)],
               aca=ACAConfig(enabled=True, benchmark_annual=12_000, actual_annual=12_000))
    s.accounts = [Account(type=AccountType.trad_401k, balance=2_000_000)]
    s.withdrawal_policy.early_access = "sepp"
    with_child = one(s).aca_subsidy[0, 0]
    s.children = []
    assert with_child > one(s).aca_subsidy[0, 0]


def test_family_maximum_by_hand():
    # 1.5 x 1,712 + 2.72 x 759 + 1.34 x 529
    t = taxes.load_tax_tables(2027)
    assert family_maximum(3_000, t) == pytest.approx(2_568 + 2_064.48 + 708.86)
    assert family_maximum(1_000, t) == pytest.approx(1_500)


def widowed_with(children) -> Scenario:
    s = parent(age=40, children=children, social_security=SocialSecurity(monthly_at_fra=2_000),
               partner=Partner(enabled=True, birth_year=1987, first_death="you",
                               first_death_age=40,
                               social_security=SocialSecurity(monthly_at_fra=0)))
    return s


def test_children_are_paid_after_a_parent_dies():
    s = widowed_with([Child(birth_year=2017)])
    paid = social_security(s, household(s, 60), [0.0] * s.n_years).childrens
    assert paid[0] == 0.0
    assert paid[1] == paid[7] == pytest.approx(0.75 * 24_000)
    assert paid[8] == 0.0  # turned 18
    three = widowed_with([Child(birth_year=2017)] * 3)
    capped = social_security(three, household(three, 60), [0.0] * s.n_years).childrens
    # 1.5 x 1,712 + 2.72 x 288 = 3,351.36 a month for the family
    assert capped[1] == pytest.approx(12 * 3_351.36)


def test_a_widowed_parent_keeps_joint_rates_two_years():
    home = household(widowed_with([Child(birth_year=2017)]), 60)
    assert [home.filing_status(t, 1) for t in range(4)] == [
        "joint", "joint", "joint", "head_of_household"]
    assert home.filing_status(1, 0) == "single"
