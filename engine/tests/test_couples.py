"""Two people filing jointly: tax tables, payroll tax, benefits and survivor years."""

import numpy as np
import pytest

from fire_engine import taxes
from fire_engine.aging import aged_to
from fire_engine.contributions import contribution_limits, couple_limits
from fire_engine.engine import SharedWorkingYears, run
from fire_engine.household import household, social_security
from fire_engine.metrics.levers import _candidates
from fire_engine.metrics.longevity import chance_alive, longevity_odds
from fire_engine.scenario import (
    Account, AccountType, ACAConfig, ExpenseStream, Income, IRMAAConfig, Partner, Profile,
    Scenario, SimSettings, SocialSecurity, example_scenario,
)


@pytest.fixture(scope="module")
def joint():
    return taxes.load_tax_tables(2027, "joint")


def couple(age=60, partner_age=60, retire=60, **partner) -> Scenario:
    """Retired in 2027 on savings, with nothing growing and no inflation surprises."""
    s = Scenario(
        profile=Profile(birth_year=2027 - age, horizon_age=95, state_tax_rate=0.0),
        accounts=[Account(type=AccountType.cash, balance=5_000_000)],
        retirement_age=retire,
        expense_streams=[ExpenseStream(name="Living", annual=60_000)],
        sim=SimSettings(start_year=2027, n_paths=1),
        irmaa=IRMAAConfig(enabled=False),
        partner=Partner(enabled=True, birth_year=2027 - partner_age, **partner))
    s.inflation.mean = 0.0
    return s


def benefits(s: Scenario):
    return social_security(s, household(s, s.retirement_age), [0.0] * s.n_years)


# ---- tax tables

def test_joint_brackets(joint):
    # 150,000 less the 33,200 deduction is 116,800 taxable:
    # 25,600 at 10%, 78,450 at 12%, 12,750 at 22%
    fed, taxable, _ = taxes.federal_tax(np.array([150_000.0]), np.array([0.0]), joint, 1.0)
    assert taxable[0] == pytest.approx(116_800)
    assert fed[0] == pytest.approx(2_560 + 9_414 + 2_805)


def test_joint_gains_and_fixed_thresholds(joint):
    # 135,300 of gains is 102,100 after the deduction: all of it at 0%
    fed, _, _ = taxes.federal_tax(np.array([0.0]), np.array([135_300.0]), joint, 1.0)
    assert fed[0] == pytest.approx(0.0)
    # Pub. 915: provisional income 30,000 + 20,000 = 50,000, over 44,000 by 6,000
    taxed = taxes.taxable_social_security(np.array([30_000.0]), np.array([40_000.0]), joint)
    assert taxed[0] == pytest.approx(0.85 * 6_000 + 6_000)
    assert taxes.niit_tax(np.array([50_000.0]), np.array([260_000.0]), joint)[0] \
        == pytest.approx(0.038 * 10_000)


def test_each_paycheck_has_its_own_wage_cap(joint):
    owed = taxes.fica_tax(np.array([300_000.0]), joint, 1.0, np.array([100_000.0]))
    # 200,000 is capped at 192,300; the extra Medicare tax starts at 250,000 together
    assert owed[0] == pytest.approx(
        0.062 * (192_300 + 100_000) + 0.0145 * 300_000 + 0.009 * 50_000)


def test_contribution_limits_for_two():
    one = np.ones(1)
    lim = contribution_limits(45, one, "family", 2027)
    both = couple_limits(lim, lim, np.array([100_000.0]), np.array([5_000.0]),
                         np.array([9_000.0]))
    assert both["401k"][0] == pytest.approx(lim["401k"][0] + 5_000)  # a small paycheck limits it
    assert both["ira"][0] == pytest.approx(2 * lim["ira"][0])
    assert both["hsa"][0] == pytest.approx(9_000)
    older = contribution_limits(57, one, "family", 2027)
    pay = np.array([100_000.0])
    assert couple_limits(older, older, pay, pay, np.array([9_000.0]))["hsa"][0] == pytest.approx(11_000)
    on_medicare = contribution_limits(66, one, "family", 2027)
    assert couple_limits(older, on_medicare, pay, pay, np.array([9_000.0]))["hsa"][0] == pytest.approx(10_000)


# ---- Social Security

def test_spouse_is_topped_up_once_both_have_claimed():
    s = couple(social_security=SocialSecurity(monthly_at_fra=800, claiming_age=62))
    s.social_security = SocialSecurity(monthly_at_fra=3_000, claiming_age=67)
    b = benefits(s)
    assert b.partners[1] == 0
    assert b.partners[2] == pytest.approx(12 * 0.7 * 800)
    # from 67: half of 3,000 is 700 more than their own 800, with no cut at 67
    assert b.partners[7] == pytest.approx(12 * (0.7 * 800 + 700))
    assert b.yours[7] == pytest.approx(12 * 3_000)


def test_spouse_benefit_is_cut_when_claimed_early():
    s = couple(social_security=SocialSecurity(monthly_at_fra=0, claiming_age=62))
    s.social_security = SocialSecurity(monthly_at_fra=2_000, claiming_age=62)
    # 35% less at 62, so 32.5% of the other's full benefit
    assert benefits(s).partners[2] == pytest.approx(12 * 2_000 * 0.325)


def test_survivor_keeps_the_larger_benefit():
    s = couple(first_death="you", first_death_age=80,
               social_security=SocialSecurity(monthly_at_fra=1_500, claiming_age=67))
    s.social_security = SocialSecurity(monthly_at_fra=3_000, claiming_age=70)
    b = benefits(s)
    assert b.total[20] == pytest.approx(12 * (3_000 * 1.24 + 1_500))  # the year of death
    assert b.yours[21] == 0
    assert b.partners[21] == pytest.approx(12 * 3_000 * 1.24)


def test_early_claim_limits_the_survivor():
    s = couple(first_death="partner", first_death_age=75,
               social_security=SocialSecurity(monthly_at_fra=3_000, claiming_age=62))
    s.social_security = SocialSecurity(monthly_at_fra=1_000, claiming_age=67)
    assert benefits(s).total[16] == pytest.approx(12 * 3_000 * 0.825)


@pytest.mark.parametrize("claimed, dies, survivor_age, survivor_claims, monthly", [
    (62, 69, 58, 62, 3_000 * (1 - 0.285 * 5 / 7)),  # 2,389, under the 82.5% cap of 2,475
    (65, 67, 57, 60, 3_000 * 0.715),  # claimed at 60, under the 2,600 that was being paid
])
def test_early_claim_is_a_cap_not_a_second_cut(claimed, dies, survivor_age, survivor_claims, monthly):
    s = couple(age=66, partner_age=survivor_age, retire=66, first_death="you", first_death_age=dies,
               social_security=SocialSecurity(monthly_at_fra=0, claiming_age=survivor_claims))
    s.social_security = SocialSecurity(monthly_at_fra=3_000, claiming_age=claimed)
    assert benefits(s).partners[-1] == pytest.approx(12 * monthly)


@pytest.mark.parametrize("own, monthly", [(1_000, 1_500), (1_400, 1_736)])
def test_waiting_credits_come_out_of_the_top_up(own, monthly):
    s = couple(social_security=SocialSecurity(monthly_at_fra=own, claiming_age=70))
    s.social_security = SocialSecurity(monthly_at_fra=3_000, claiming_age=67)
    assert benefits(s).partners[10] == pytest.approx(12 * monthly)


def test_early_death_is_averaged_over_fewer_years():
    s = couple(age=45, partner_age=60, retire=60, first_death="you", first_death_age=45,
               social_security=SocialSecurity(monthly_at_fra=0, claiming_age=67))
    s.social_security = SocialSecurity(benefit_mode="estimated", work_start_age=22,
                                       prior_avg_earnings=80_000)
    b = social_security(s, household(s, 60), [80_000.0] + [0.0] * (s.n_years - 1))
    # 22 to 44 is 23 years, less five: 18. 0.9 x 1,340 + 0.32 x (6,666.67 - 1,340)
    assert b.partners[7] == pytest.approx(12 * (1_206 + 0.32 * (80_000 / 12 - 1_340)))


def test_young_survivor_waits_until_sixty():
    s = couple(age=50, partner_age=50, retire=50, first_death="you", first_death_age=52,
               social_security=SocialSecurity(monthly_at_fra=0, claiming_age=60))
    s.social_security = SocialSecurity(monthly_at_fra=2_000, claiming_age=67)
    b = benefits(s)
    assert b.total[9] == 0
    assert b.total[10] == pytest.approx(12 * 2_000 * 0.715)


# ---- the simulation

def test_survivor_files_alone_and_spends_less():
    s = couple(first_death="partner", first_death_age=70, survivor_spending=0.75)
    s.medical_streams = [ExpenseStream(name="Premiums", annual=6_000)]
    s.accounts = [Account(type=AccountType.trad_ira, balance=5_000_000)]
    s.withdrawal_policy.cash_buffer = 0
    r = run(s, deterministic=True)
    spent = r.expenses[0] / r.cum_inflation[0, :-1]
    assert spent[10] == pytest.approx(66_000)
    assert spent[11] == pytest.approx(45_000 + 3_000)

    def owed(net, tables, over_65):
        """Tax on a withdrawal that leaves `net` to spend."""
        gross = net
        t = taxes.load_tax_tables(2027, tables)
        extra = over_65 * t.additional_deduction_65
        for _ in range(100):
            fed, _, _ = taxes.federal_tax(np.array([max(gross - extra, 0.0)]), np.zeros(1), t, 1.0)
            gross = net + fed[0]
        return gross - net

    tax = r.taxes_paid[0] / r.cum_inflation[0, :-1]
    # required withdrawals start at 75, after both of these years
    assert tax[10] == pytest.approx(owed(66_000, "joint", 2), abs=3)
    assert tax[11] == pytest.approx(owed(48_000, "single", 1), abs=3)


def test_pay_and_retirement_follow_each_person():
    s = couple(age=40, partner_age=35, retire=45, retirement_age=50,
               income=Income(gross_salary=50_000, real_growth=0.0, growth_mode="real"))
    s.income = Income(gross_salary=100_000, real_growth=0.0, growth_mode="real")
    w = run(s, deterministic=True)
    pay = w.wages[0] / w.cum_inflation[0, :-1]
    assert pay[4] == pytest.approx(150_000)
    assert pay[5] == pytest.approx(50_000)
    assert pay[15] == 0
    s.partner.retirement_age = None  # stops the same year
    assert run(s, deterministic=True).wages[0, 5] == 0


def test_marketplace_cover_ends_for_each_at_65():
    s = couple(age=63, partner_age=60, retire=63)
    s.accounts = [Account(type=AccountType.cash, balance=5_000_000)]
    s.aca = ACAConfig(enabled=True, benchmark_annual=20_000, actual_annual=20_000)
    r = run(s, deterministic=True)
    premium = (r.net_health_cost + r.aca_subsidy)[0] / r.cum_inflation[0, :-1]
    assert premium[:2] == pytest.approx([20_000, 20_000])
    assert premium[2:5] == pytest.approx([10_000] * 3)
    assert premium[5] == 0


def test_two_on_medicare_pay_two_surcharges():
    s = couple(age=70, partner_age=70, retire=70)
    s.irmaa.enabled = True
    s.accounts = [Account(type=AccountType.trad_ira, balance=9_000_000)]
    s.expense_streams[0].annual = 200_000  # about 250,000 of income: the first joint tier
    r = run(s, deterministic=True)
    cost = r.net_health_cost[0, 3] / r.cum_inflation[0, 3]
    assert cost == pytest.approx(2 * 12 * (83.7 + 15.4), rel=1e-6)


def test_without_a_partner_nothing_changes():
    s = example_scenario()
    other = s.model_copy(deep=True)
    other.partner.income.gross_salary = 90_000
    other.partner.first_death = "you"
    assert np.array_equal(run(s).net_worth, run(other).net_worth)


@pytest.mark.parametrize("ends", [None, 58])
def test_shared_working_years_match_separate_runs(ends):
    s = example_scenario()
    s.sim.n_paths = 50
    s.partner = Partner(
        enabled=True, birth_year=1975, retirement_age=ends, income=Income(gross_salary=60_000),
        social_security=SocialSecurity(benefit_mode="estimated", claiming_age=62,
                                       work_start_age=22, prior_avg_earnings=50_000))
    shared = SharedWorkingYears()
    run(s, retirement_age=50, shared=shared)
    a, b = run(s, retirement_age=45, shared=shared), run(s, retirement_age=45)
    assert np.array_equal(a.net_worth, b.net_worth)


def test_odds_count_either_person_alive():
    s = couple(age=65, partner_age=60)
    one = chance_alive("average", 65, np.arange(65, 96))
    two = chance_alive("average", 60, np.arange(60, 91))
    odds = longevity_odds(run(s, deterministic=True))
    assert odds["alive"][20] == pytest.approx(1 - (1 - one[20]) * (1 - two[20]))


def test_moves_include_the_partner():
    s = couple(age=55, partner_age=53, retire=62, retirement_age=60,
               income=Income(gross_salary=50_000),
               social_security=SocialSecurity(monthly_at_fra=1_500, claiming_age=67))
    moves = {key: plan for key, _, plan in _candidates(s, 60, False)}
    assert moves["partner_works_longer"].partner.retirement_age == 61
    assert moves["partner_claims_later"].partner.social_security.claiming_age == 70
    assert moves["earn_more"].partner.income.gross_salary == pytest.approx(55_000)


def test_a_death_before_the_plan_starts_stays_in_the_past():
    s = couple(age=40, partner_age=40, retire=65, first_death="partner", first_death_age=50,
               income=Income(gross_salary=50_000),
               social_security=SocialSecurity(monthly_at_fra=3_000, claiming_age=67))
    later = aged_to(s, 60)
    home = household(later, 65)
    assert not home.joint(0) and home.partner_salary[0] == 0
    # what the partner had earned by 50 is still passed on, whole from 67
    assert benefits(later).total[7] == pytest.approx(12 * 3_000)


def test_half_the_brokerage_gain_is_wiped_out_at_the_first_death():
    s = couple(first_death="partner", first_death_age=61)
    s.accounts = [Account(type=AccountType.taxable, balance=9_000_000, cost_basis=0)]
    s.expense_streams[0].annual = 400_000
    s.partner.survivor_spending = 1.0
    with_death = run(s, deterministic=True).taxes_paid[0]
    s.partner.first_death_age = 95
    # the survivor's rates are higher, yet the first sale after the death costs less
    assert with_death[2] < run(s, deterministic=True).taxes_paid[0, 2]


def test_aged_plan_carries_the_partner():
    s = couple(age=40, partner_age=38, retire=50,
               income=Income(gross_salary=50_000, real_growth=0.02, growth_mode="real"),
               social_security=SocialSecurity(benefit_mode="estimated", work_start_age=22,
                                              prior_avg_earnings=40_000))
    later = aged_to(s, 45)
    assert later.partner.income.gross_salary == pytest.approx(50_000 * 1.02 ** 5)
    record = later.partner.social_security.recorded_earnings
    assert record[37] == 40_000 and record[42] == pytest.approx(50_000 * 1.02 ** 4)
    assert 43 not in record
