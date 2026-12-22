"""The either-or decisions and the cover for a lost paycheck."""

import numpy as np
import pytest

from fire_engine import example_scenario
from fire_engine.engine import run
from fire_engine.metrics import choice, left_behind, longevity_odds, protection
from fire_engine.metrics.choices import _best
from fire_engine.scenario import (
    ACAConfig, Account, AccountType, Child, ExpenseStream, Income, IncomeStream, IRMAAConfig, Partner,
    Profile, Scenario, SimSettings, SocialSecurity,
)

PATHS = 60


def steady(age=40, horizon=50, retire=60, pay=60_000.0, savings=100_000.0, **fields) -> Scenario:
    """Prices and markets stand still, so every path is the same."""
    s = Scenario(
        profile=Profile(birth_year=2027 - age, horizon_age=horizon, state_tax_rate=0.0),
        accounts=[Account(type=AccountType.cash, balance=savings)],
        income=Income(gross_salary=pay, real_growth=0.0, growth_mode="real"),
        retirement_age=retire,
        expense_streams=[ExpenseStream(name="Living", annual=40_000)],
        sim=SimSettings(start_year=2027, n_paths=2), irmaa=IRMAAConfig(enabled=False), **fields)
    s.inflation.mean = s.inflation.initial = s.inflation.sigma = 0.0
    s.market.mode, s.market.dividend_yield, s.market.bond_yield = "parametric", 0.0, 0.0
    for asset in (s.market.stocks, s.market.bonds, s.market.cash):
        asset.real_cagr = asset.vol = 0.0
    s.waterfall = [w for w in s.waterfall if w.account is AccountType.taxable]
    return s


# ---- choices

def test_claiming_tries_every_age_still_open():
    s = example_scenario()
    r = choice(s, "claiming", PATHS)
    assert [o["scenario"]["social_security"]["claiming_age"] for o in r["options"]] == list(range(62, 71))
    assert [o["id"] for o in r["options"] if o["current"]] == ["67"]
    s.profile.birth_year = s.sim.start_year - 68
    s.social_security.claiming_age = 70
    assert [o["id"] for o in choice(s, "claiming", PATHS)["options"]] == ["68", "69", "70"]
    s.social_security.claiming_age = 66
    assert choice(s, "claiming", PATHS)["options"] == []


def test_claiming_for_two():
    s = example_scenario()
    s.partner = Partner(enabled=True, birth_year=1998)
    s.partner.social_security.claiming_age = 66
    r = choice(s, "claiming", PATHS)
    assert len(r["options"]) == 4 * 5  # the planned 66 joins the four ages tried
    assert [o["id"] for o in r["options"] if o["current"]] == ["67-66"]
    # the older of two people with the same death rates is expected to die first
    assert r["first_death"]["who"] == "partner" and 75 <= r["first_death"]["age"] <= 85
    assert all(o["scenario"]["partner"]["first_death"] == "none" for o in r["options"])
    s.partner.first_death = "you"
    assert choice(s, "claiming", PATHS)["first_death"] is None


def test_waiting_to_claim_is_worth_more_to_a_couple_who_leave_a_survivor():
    s = steady(age=64, horizon=95, retire=64, pay=0.0, savings=400_000.0,
               social_security=SocialSecurity(monthly_at_fra=3_000),
               partner=Partner(enabled=True, birth_year=1963, first_death="you",
                               first_death_age=80, social_security=SocialSecurity()))
    r = choice(s, "claiming", 2)
    left = {o["id"]: o["left_behind"] for o in r["options"]}
    assert left["70-67"] > left["67-67"] > left["64-67"]


def test_saving_swaps_only_the_401k():
    r = choice(example_scenario(), "saving", PATHS)
    roth = next(o for o in r["options"] if o["id"] == "roth")["scenario"]
    used = {step["account"] for step in roth["waterfall"]} | {
        step["account"] for seg in roth["waterfall_schedule"] for step in seg["steps"]}
    assert used == {"roth_401k", "roth_ira", "hsa", "taxable"}
    assert r["options"][0]["current"] and not r["options"][1]["current"]


def test_converting_knows_the_plan_it_already_has():
    s = example_scenario()
    assert [o["id"] for o in choice(s, "converting", PATHS)["options"] if o["current"]] == ["12"]
    s.conversion_rule.kind, s.conversion_rule.annual_amount = "fixed", 20_000
    r = choice(s, "converting", PATHS)
    assert [o["id"] for o in r["options"] if o["current"]] == ["current"]
    s.conversion_rule.kind = "none"
    assert next(o for o in choice(s, "converting", PATHS)["options"] if o["current"])["id"] == "none"


def test_safety_comes_before_money():
    def option(odds, money):
        return {"outlasts_you": odds, "left_behind": money}
    assert _best([option(0.90, 900), option(0.95, 100), option(0.948, 200)]) == 2


def test_what_is_left_counts_tax_and_the_odds_of_dying_at_each_age():
    s = steady(age=80, horizon=82, retire=80, pay=0.0, savings=0.0)
    s.expense_streams = []
    s.accounts = [Account(type=AccountType.cash, balance=100_000)]
    assert left_behind(run(s)) == pytest.approx(100_000)
    s.accounts = [Account(type=AccountType.trad_ira, balance=100_000)]
    # required withdrawals move some of it to cash, taxed at 0% here
    moved = run(s).rmds[0]
    alive = np.array(longevity_odds(run(s))["alive"])
    untaxed = 100_000 - np.cumsum(moved)
    expected = (100_000 - 0.22 * untaxed) @ [1 - alive[1], alive[1] - alive[2], alive[2]]
    assert left_behind(run(s))[0] == pytest.approx(expected)


# ---- protection

def with_partner(**fields) -> Scenario:
    return steady(partner=Partner(enabled=True, birth_year=1987, survivor_spending=1.0,
                                  social_security=SocialSecurity()), **fields)


def test_life_cover_fills_the_gap_by_hand():
    s = with_partner()
    saved = run(s, deterministic=True).net_worth[0, 1]  # after this year's pay
    [you] = protection(s, 2)["people"]
    gap = 10 * 40_000 - saved
    assert gap <= you["life"]["cover"] < gap + 25_000
    assert you["life"]["success_without"] == 0.0


def test_side_work_stops_with_you_but_rent_goes_on():
    s = with_partner()
    s.income_streams = [IncomeStream(name="Rent", annual=10_000, growth_mode="real")]
    rent = protection(s, 2)["people"][0]["life"]["cover"]
    s.income_streams = [IncomeStream(name="Gig", annual=10_000, growth_mode="real", ss_covered=True)]
    gig = protection(s, 2)["people"][0]["life"]["cover"]
    assert gig - rent >= 75_000


def test_income_cover_fills_the_gap_by_hand():
    s = steady()
    saved = run(s, deterministic=True).net_worth[0, 1]
    [you] = protection(s, 2)["people"]
    need = you["work"]["income"]
    s2 = s.model_copy(deep=True)
    s2.income.gross_salary = 0
    # ten more years at 40,000, less savings; the benefit is taxed above the deduction
    gap = 40_000 - saved / 10
    tax = 0.10 * max(gap - 16_600, 0) / 0.9
    assert need == pytest.approx(gap + tax, abs=1_500)
    assert you["life"] is None  # nobody depends on them


def test_one_parent_covers_what_children_still_cost():
    s = steady(children=[Child(birth_year=2017, annual_cost=20_000, college_annual=30_000)],
               savings=60_000, horizon=60)  # a plan that cannot last still says what they need
    [you] = protection(s, 2)["people"]
    # 7 more years at 20,000 and four of college, less 60,000 saved
    assert you["life"]["cover"] == pytest.approx(200_000)


def test_each_paycheck_is_judged_and_retirees_have_none():
    s = with_partner()
    s.partner.income = Income(gross_salary=30_000, real_growth=0.0, growth_mode="real")
    people = protection(s, 2)["people"]
    assert [p["who"] for p in people] == ["you", "partner"]
    assert people[1]["work"]["income"] == 0.0  # your pay alone carries the plan
    s.retirement_age = 40
    assert protection(steady(retire=40, savings=900_000), 2)["people"] == []


def test_a_plan_that_fails_anyway_gets_no_cover():
    r = protection(steady(pay=20_000, savings=0), 2)
    assert r["plan_too_weak"] and r["people"][0]["work"] is None


def test_cover_includes_health_insurance_that_came_with_the_job():
    s = with_partner()
    without = protection(s, 2)["people"][0]
    s.aca = ACAConfig(enabled=True, benchmark_annual=0.0, actual_annual=10_000)
    [you] = protection(s, 2)["people"]
    # nine or ten more years of premiums, at half price for a survivor
    assert 25_000 <= you["life"]["cover"] - without["life"]["cover"] <= 75_000
    assert you["work"]["income"] - without["work"]["income"] == pytest.approx(10_000, abs=2_000)


def test_income_cover_is_the_same_whichever_partner_is_the_only_earner():
    s = with_partner(aca=ACAConfig(enabled=True, actual_annual=10_000))
    [you] = protection(s, 2)["people"]
    s.partner.birth_year = s.profile.birth_year
    s.partner.income, s.income = s.income, Income(gross_salary=0.0)
    s.partner.retirement_age = s.retirement_age
    [partner] = protection(s, 2)["people"]
    assert partner["work"]["income"] == you["work"]["income"]
    assert partner["life"]["cover"] == you["life"]["cover"]


def test_a_child_only_planned_is_not_born_after_a_death():
    def life(*born):
        s = with_partner(children=[Child(birth_year=y, annual_cost=20_000) for y in born])
        return protection(s, 2)["people"][0]["life"]["cover"]
    assert life(2030) == life()
    assert life(2028) > life()  # may already be on the way


def test_one_parent_needs_no_cover_for_a_child_only_planned():
    assert protection(steady(children=[Child(birth_year=2030, annual_cost=20_000)]), 2)[
        "people"][0]["life"] is None
