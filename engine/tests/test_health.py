"""ACA premium-subsidy (pre-65) and IRMAA Medicare surcharge (65+) modeling."""

import time

import numpy as np
import pytest

from fire_engine import Scenario, run
from fire_engine.health_costs import aca_subsidy, irmaa_surcharge
from fire_engine.scenario import (
    ACAConfig,
    Account,
    AccountType,
    ConversionRule,
    ExpenseStream,
    IRMAABracket,
    IRMAAConfig,
    Income,
    InflationModel,
    MarketModel,
    Profile,
    SimSettings,
    example_scenario,
)
from fire_engine.taxes import load_tax_tables

FROZEN = dict(
    market=MarketModel(mode="parametric",
                       stocks={"real_cagr": 0.0, "vol": 0.0},
                       bonds={"real_cagr": 0.0, "vol": 0.0},
                       cash={"real_cagr": 0.0, "vol": 0.0}, dividend_yield=0.0, bond_yield=0.0),
    inflation=InflationModel(mean=0.0, persistence=0.0, sigma=0.0, initial=0.0),
)


def _subsidy(ratios, rules, benchmark=100_000.0):
    fpl = np.full(len(ratios), 10_000.0)
    magi = np.array(ratios) * fpl
    big = np.full(len(ratios), benchmark)
    out = aca_subsidy(magi, fpl, big, big, rules, load_tax_tables(2026).aca_applicable_pct)
    return (big - out) / magi  # the expected contribution as a share of MAGI


def test_enhanced_schedule_has_no_cliff():
    assert np.allclose(_subsidy([1.0, 1.5, 2.0, 3.0, 4.0, 6.0], "enhanced"),
                       [0.0, 0.0, 0.02, 0.06, 0.085, 0.085])


def test_current_law_schedule_and_cliff():
    # Rev. Proc. 2025-25: 4.19% at 150% FPL, 6.60% at 200%, 9.96% from 300% to 400%
    assert np.allclose(_subsidy([1.5, 2.0, 3.0, 4.0], "current_law"),
                       [0.0419, 0.0660, 0.0996, 0.0996])
    over = aca_subsidy(np.array([40_001.0]), np.array([10_000.0]), np.array([12_000.0]),
                        np.array([12_000.0]), "current_law",
                        load_tax_tables(2026).aca_applicable_pct)
    assert over[0] == 0.0


def test_irmaa_surcharge_steps():
    brackets = [IRMAABracket(magi_threshold=106000, annual_surcharge=1050),
                IRMAABracket(magi_threshold=133000, annual_surcharge=2640)]
    infl = np.ones(4)
    magi = np.array([90000, 120000, 140000, 200000])
    out = irmaa_surcharge(magi, brackets, infl)
    assert np.allclose(out, [0.0, 1050, 2640, 2640])


def _aca_retiree() -> Scenario:
    """Retired at 47, funds 40k from a no-gain taxable account, and converts a
    fixed 50k/yr — so MAGI ≈ 50k (≈332% of the single FPL)."""
    return Scenario(
        profile=Profile(birth_year=1979, horizon_age=70, state_tax_rate=0.0),
        accounts=[Account(type=AccountType.taxable, balance=600_000, cost_basis=600_000),
                  Account(type=AccountType.trad_ira, balance=900_000)],
        income=Income(gross_salary=0),
        retirement_age=47,
        expense_streams=[ExpenseStream(name="living", annual=40000, essential=True)],
        conversion_rule=ConversionRule(kind="fixed", annual_amount=50000, end_age=64),
        aca=ACAConfig(enabled=True, benchmark_annual=12000, actual_annual=12000),
        sim=SimSettings(n_paths=3, start_year=2026),
        **FROZEN,
    )


def test_aca_subsidy_engine_value_and_stops_at_65():
    r = run(_aca_retiree())
    # year 0 (age 47), MAGI = 50k = 319% FPL: 9.96% -> net 4980, subsidy 7020
    assert r.aca_subsidy[0, 0] == pytest.approx(7020, abs=5)
    assert r.net_health_cost[0, 0] == pytest.approx(4980, abs=5)
    # net premium never exceeds the actual premium
    actual_nom = 12000 * r.cum_inflation[:, :-1]
    assert (r.net_health_cost <= actual_nom + 1e-6).all()
    # ACA stops at Medicare age: no health cost at 65+
    post65 = r.ages >= 65
    assert np.allclose(r.net_health_cost[:, post65], 0.0)


def test_aca_can_start_after_retirement():
    s = _aca_retiree()
    s.aca = ACAConfig(
        enabled=True,
        benchmark_annual=12000,
        actual_annual=12000,
        coverage_start_age=50,
    )
    r = run(s)
    pre50 = r.ages < 50
    start_idx = np.where(r.ages == 50)[0][0]
    assert np.allclose(r.net_health_cost[:, pre50], 0.0)
    assert np.all(r.net_health_cost[:, start_idx] > 0)
    assert np.all(r.aca_subsidy[:, start_idx] > 0)


def test_crossing_the_cliff_costs_the_whole_subsidy_unless_protected():
    s = _aca_retiree()
    s.conversion_rule.annual_amount = 80_000  # 511% FPL
    r = run(s)
    assert r.aca_subsidy[0, 0] == 0.0
    assert r.net_health_cost[0, 0] == pytest.approx(12_000)

    s.conversion_rule.protect_aca_subsidy = True
    guarded = run(s)
    assert guarded.conversions[0, 0] == pytest.approx(0.99 * 4 * 15_650, rel=1e-6)
    assert guarded.aca_subsidy[0, 0] > 5_000


def test_enhanced_credits_remain_available_as_a_what_if():
    s = _aca_retiree()
    s.conversion_rule.annual_amount = 80_000
    s.aca.subsidy_rules = "enhanced"
    assert run(s).aca_subsidy[0, 0] == pytest.approx(12_000 - 0.085 * 80_000)


def test_aca_disabled_is_zero():
    s = _aca_retiree()
    s.aca = ACAConfig(enabled=False)
    r = run(s)
    assert np.allclose(r.net_health_cost, 0.0)
    assert np.allclose(r.aca_subsidy, 0.0)


def test_irmaa_engine_surcharge_at_65():
    # born 1961 -> start_age 65; convert 120k/yr so MAGI ≈ 120k -> first tier
    s = Scenario(
        profile=Profile(birth_year=1961, horizon_age=75, state_tax_rate=0.0),
        accounts=[Account(type=AccountType.taxable, balance=400_000, cost_basis=400_000),
                  Account(type=AccountType.trad_ira, balance=2_000_000)],
        income=Income(gross_salary=0),
        retirement_age=65,
        expense_streams=[ExpenseStream(name="living", annual=30000, essential=True)],
        conversion_rule=ConversionRule(kind="fixed", annual_amount=120000, end_age=74),
        irmaa=IRMAAConfig(enabled=True),
        sim=SimSettings(n_paths=3, start_year=2026),
        **FROZEN,
    )
    r = run(s)
    assert r.net_health_cost[0, 0] == pytest.approx(12 * (81.20 + 14.50), abs=1)


def test_irmaa_two_year_magi_lag():
    # Retiree at 65 with ~30k baseline MAGI (below every tier) and a single
    # 200k conversion at age 68: the surcharge must appear at 70 (keyed off
    # the age-68 MAGI), not in the conversion year itself.
    s = Scenario(
        profile=Profile(birth_year=1961, horizon_age=75, state_tax_rate=0.0),
        accounts=[Account(type=AccountType.taxable, balance=800_000, cost_basis=800_000),
                  Account(type=AccountType.trad_ira, balance=1_000_000)],
        income=Income(gross_salary=0),
        retirement_age=65,
        expense_streams=[ExpenseStream(name="living", annual=30000, essential=True)],
        conversion_rule=ConversionRule(kind="fixed", annual_amount=200000,
                                       start_age=68, end_age=68),
        irmaa=IRMAAConfig(enabled=True),
        sim=SimSettings(n_paths=3, start_year=2026),
        **FROZEN,
    )
    r = run(s)
    by_age = {age: r.net_health_cost[0, i] for i, age in enumerate(r.ages)}
    assert by_age[68] == pytest.approx(0.0, abs=1)   # spike year: no surcharge yet
    assert by_age[69] == pytest.approx(0.0, abs=1)
    assert by_age[70] == pytest.approx(12 * (324.60 + 60.40), abs=1)  # 200k MAGI -> third tier, 2 yrs later
    assert by_age[71] == pytest.approx(0.0, abs=1)   # back to baseline MAGI


def test_health_features_performance_budget():
    s = example_scenario()
    s.sim.n_paths = 2000
    s.aca = ACAConfig(enabled=True, benchmark_annual=12000, actual_annual=11000)
    s.irmaa = IRMAAConfig(enabled=True)
    run(s)  # warm
    start = time.perf_counter()
    run(s)
    elapsed = time.perf_counter() - start
    assert elapsed < 0.75, f"engine too slow with ACA+IRMAA on: {elapsed:.2f}s"


def test_saved_2025_irmaa_defaults_fall_back_to_the_published_table():
    from fire_engine.scenario.health import _LEGACY_2025_TIERS
    legacy = [{"magi_threshold": m, "annual_surcharge": c} for m, c in _LEGACY_2025_TIERS]
    assert IRMAAConfig(brackets=legacy).brackets == []
    custom = [{"magi_threshold": 90000, "annual_surcharge": 500}]
    assert len(IRMAAConfig(brackets=custom).brackets) == 1


def _living_on_traditional(roth: float) -> Scenario:
    """At 60 the premium of 12,000 is what pushes the draw past the limit of 62,600."""
    s = _aca_retiree()
    s.profile.birth_year = s.sim.start_year - 60
    s.retirement_age = 60
    s.accounts = [Account(type=AccountType.trad_401k, balance=2_000_000),
                  Account(type=AccountType.roth_ira, balance=roth, roth_contribution_basis=roth)]
    s.expense_streams = [ExpenseStream(name="Living", annual=60_000)]
    s.conversion_rule.kind, s.conversion_rule.bracket_top = "fill_bracket", "12"
    return s


def test_protecting_the_subsidy_spends_roth_money_above_the_limit():
    s = _living_on_traditional(roth=200_000)
    assert run(s).aca_subsidy[0, 0] == 0.0
    s.conversion_rule.protect_aca_subsidy = True
    r = run(s)
    limit = 0.99 * 4 * 15_650
    assert r.magi[0, 0] == pytest.approx(limit, abs=2)
    assert r.aca_subsidy[0, 0] > 5_000
    roth = sum(v[0, 0] for k, v in r.withdrawals.items() if k.startswith("roth"))
    assert roth > 0 and r.shortfall[0, 0] == 0.0


def test_too_little_roth_is_not_spent_on_a_lost_subsidy():
    s = _living_on_traditional(roth=500)
    s.conversion_rule.protect_aca_subsidy = True
    r = run(s)
    assert r.aca_subsidy[0, 0] == 0.0
    assert sum(v[0, 0] for k, v in r.withdrawals.items() if k.startswith("roth")) == 0.0
