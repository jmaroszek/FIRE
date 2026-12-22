"""Hand-computed 2026 single-filer tax cases."""

import numpy as np
import pytest

from fire_engine import taxes


@pytest.fixture(scope="module")
def tables():
    return taxes.load_tax_tables(2026)


def test_bracket_tax_hand_case(tables):
    # taxable 50,000: 12,400*10% + 37,600*12% = 5,752
    tax = taxes.bracket_tax(np.array([50000.0]), tables.ordinary_thresholds,
                            tables.ordinary_rates, 1.0)
    assert tax[0] == pytest.approx(5752.0)


def test_bracket_tax_top_bracket(tables):
    # taxable 1,000,000 reaches the 37% bracket
    tax = taxes.bracket_tax(np.array([1_000_000.0]), tables.ordinary_thresholds,
                            tables.ordinary_rates, 1.0)
    hand = (12400 * 0.10 + (50400 - 12400) * 0.12 + (105700 - 50400) * 0.22
            + (201775 - 105700) * 0.24 + (256225 - 201775) * 0.32
            + (640600 - 256225) * 0.35 + (1_000_000 - 640600) * 0.37)
    assert tax[0] == pytest.approx(hand)


def test_standard_deduction_applied(tables):
    # gross ordinary 66,100 -> taxable 50,000 -> 5,752
    fed, ord_taxable, _ = taxes.federal_tax(np.array([66100.0]), np.array([0.0]),
                                            tables, 1.0)
    assert ord_taxable[0] == pytest.approx(50000.0)
    assert fed[0] == pytest.approx(5752.0)


def test_ltcg_zero_bracket(tables):
    # no ordinary income, 40k gains: fully inside the 0% bracket (after the
    # deduction shields part, even more so)
    fed, _, _ = taxes.federal_tax(np.array([0.0]), np.array([40000.0]), tables, 1.0)
    assert fed[0] == pytest.approx(0.0)


def test_ltcg_stacking(tables):
    # ordinary TAXABLE 40,000 + 20,000 gains: gains fill 49,450-40,000=9,450
    # at 0%, remaining 10,550 at 15% = 1,582.50
    ltcg = taxes.ltcg_stacked_tax(np.array([40000.0]), np.array([20000.0]),
                                  tables, 1.0)
    assert ltcg[0] == pytest.approx(10550 * 0.15)


def test_deduction_spillover_to_ltcg(tables):
    # ordinary 10,000 (< 16,100 deduction): leftover 6,100 shields gains.
    # gains 60,000 -> taxable 53,900: 49,450 at 0%, 4,450 at 15% = 667.50
    fed, ord_taxable, ltcg_taxable = taxes.federal_tax(
        np.array([10000.0]), np.array([60000.0]), tables, 1.0)
    assert ord_taxable[0] == pytest.approx(0.0)
    assert ltcg_taxable[0] == pytest.approx(53900.0)
    assert fed[0] == pytest.approx(4450 * 0.15)


def test_inflation_scales_brackets(tables):
    # doubling all thresholds at 2x inflation: tax(2*income) = 2*tax(income)
    base = taxes.bracket_tax(np.array([50000.0]), tables.ordinary_thresholds,
                             tables.ordinary_rates, 1.0)
    scaled = taxes.bracket_tax(np.array([100000.0]), tables.ordinary_thresholds,
                               tables.ordinary_rates, 2.0)
    assert scaled[0] == pytest.approx(2 * base[0])


def test_fica(tables):
    tax = taxes.fica_tax(np.array([100000.0, 200000.0]), tables, 1.0)
    assert tax[0] == pytest.approx(100000 * 0.0765)
    assert tax[1] == pytest.approx(184500 * 0.062 + 200000 * 0.0145)


def test_taxable_ss_below_base(tables):
    # provisional = 10,000 other + 0.5*18,000 = 19,000 < 25,000 -> none taxed
    taxed = taxes.taxable_social_security(np.array([10000.0]), np.array([18000.0]), tables)
    assert taxed[0] == pytest.approx(0.0)


def test_taxable_ss_50pct_tier(tables):
    # B=12,000, other=20,000 -> provisional 26,000 in (25k, 34k]
    # taxable = min(0.5*B=6,000, 0.5*(26,000-25,000)=500) = 500
    taxed = taxes.taxable_social_security(np.array([20000.0]), np.array([12000.0]), tables)
    assert taxed[0] == pytest.approx(500.0)


def test_taxable_ss_85pct_tier_partial(tables):
    # B=20,000, other=25,000 -> provisional 35,000 > 34,000
    # taxable = min(0.85*B=17,000, 0.85*(35,000-34,000)=850 + min(0.5*B,4,500)=4,500) = 5,350
    taxed = taxes.taxable_social_security(np.array([25000.0]), np.array([20000.0]), tables)
    assert taxed[0] == pytest.approx(5350.0)


def test_taxable_ss_85pct_cap(tables):
    # high provisional income hits the statutory 85% ceiling on the benefit
    taxed = taxes.taxable_social_security(np.array([80000.0]), np.array([20000.0]), tables)
    assert taxed[0] == pytest.approx(0.85 * 20000.0)


def test_taxable_ss_capital_gains_count_as_provisional(tables):
    # LTCG is part of provisional income even though it's taxed at LTCG rates:
    # passing it via other_income must trigger the same taxation as ordinary income
    taxed = taxes.taxable_social_security(np.array([40000.0]), np.array([20000.0]), tables)
    assert taxed[0] == pytest.approx(0.85 * 20000.0)


def test_taxable_ss_thresholds_not_inflation_indexed(tables):
    # The function takes no inflation factor: the same nominal income later in a
    # high-inflation path is taxed identically, so the real thresholds erode —
    # the modeled "tax torpedo". Vectorized across paths.
    other = np.array([20000.0, 20000.0])
    ss = np.array([12000.0, 12000.0])
    taxed = taxes.taxable_social_security(other, ss, tables)
    assert taxed[0] == pytest.approx(500.0)
    assert taxed[1] == pytest.approx(500.0)


def test_bracket_top_lookup(tables):
    infl = np.array([1.0])
    assert taxes.ordinary_bracket_top("std_deduction", tables, infl)[0] == 0.0
    assert taxes.ordinary_bracket_top("12", tables, infl)[0] == pytest.approx(50400.0)
    assert taxes.ordinary_bracket_top("22", tables, infl)[0] == pytest.approx(105700.0)


def test_income_tax_ss_torpedo_and_ltcg_stacking(tables):
    # Retiree: $30k traditional withdrawal (ordinary) + $20k realized LTCG + $20k SS.
    # High provisional income drags the benefit to the statutory 85% cap (torpedo),
    # which then stacks into ordinary income beneath the LTCG.
    r = taxes.income_tax(
        wages=np.array([0.0]), pretax=np.array([0.0]), rmd=np.array([0.0]),
        conversions=np.array([0.0]), withdrawal_ordinary=np.array([30000.0]),
        cash_interest=np.array([0.0]), dividends=np.array([0.0]),
        withdrawal_ltcg=np.array([20000.0]), withdrawal_penalty_base=np.array([0.0]),
        ss_benefits=np.array([20000.0]), tables=tables, tables_eff=tables,
        infl=np.array([1.0]), state_rate=0.05,
    )
    assert r.ordinary_excl_ss[0] == pytest.approx(30000.0)
    assert r.ltcg[0] == pytest.approx(20000.0)
    assert r.taxable_ss[0] == pytest.approx(0.85 * 20000.0)          # 85% cap
    assert r.ordinary[0] == pytest.approx(30000.0 + 0.85 * 20000.0)
    # the decomposed pieces faithfully compose the standalone building blocks
    fed, ot, lt = taxes.federal_tax(r.ordinary, r.ltcg, tables, np.array([1.0]))
    assert r.federal[0] == pytest.approx(fed[0])
    assert r.state[0] == pytest.approx(0.05 * (ot[0] + lt[0] - r.taxable_ss[0]))
    assert r.total[0] == pytest.approx(r.federal[0] + r.state[0] + r.fica[0] + r.penalty[0])


def test_income_tax_fica_and_early_penalty(tables):
    # Still-working early retiree: wages drive FICA, and an early traditional
    # draw (penalty_base) takes the 10% penalty; SS below base is untaxed.
    r = taxes.income_tax(
        wages=np.array([40000.0]), pretax=np.array([0.0]), rmd=np.array([0.0]),
        conversions=np.array([0.0]), withdrawal_ordinary=np.array([10000.0]),
        cash_interest=np.array([0.0]), dividends=np.array([0.0]),
        withdrawal_ltcg=np.array([0.0]), withdrawal_penalty_base=np.array([10000.0]),
        ss_benefits=np.array([0.0]), tables=tables, tables_eff=tables,
        infl=np.array([1.0]), state_rate=0.0,
    )
    assert r.fica[0] == pytest.approx(taxes.fica_tax(np.array([40000.0]), tables, 1.0)[0])
    assert r.penalty[0] == pytest.approx(tables.early_penalty * 10000.0)
    assert r.taxable_ss[0] == 0.0
    assert r.state[0] == 0.0


def test_niit_below_threshold(tables):
    # MAGI 150,000 < 200,000: no NIIT no matter the investment income
    tax = taxes.niit_tax(np.array([50000.0]), np.array([150000.0]), tables)
    assert tax[0] == pytest.approx(0.0)


def test_niit_capped_by_magi_excess(tables):
    # MAGI 210,000: excess 10,000 < investment income 50,000 -> 3.8% on 10,000
    tax = taxes.niit_tax(np.array([50000.0]), np.array([210000.0]), tables)
    assert tax[0] == pytest.approx(0.038 * 10000.0)


def test_niit_capped_by_investment_income(tables):
    # MAGI 400,000: excess 200,000 > investment income 30,000 -> 3.8% on 30,000
    tax = taxes.niit_tax(np.array([30000.0]), np.array([400000.0]), tables)
    assert tax[0] == pytest.approx(0.038 * 30000.0)


def test_niit_threshold_not_inflation_indexed(tables):
    # niit_tax takes no inflation factor: the same nominal MAGI is taxed
    # identically regardless of the path's inflation — the unindexed-threshold
    # drift, same statute pattern as the SS provisional bases.
    tax = taxes.niit_tax(np.array([30000.0, 30000.0]), np.array([220000.0, 220000.0]), tables)
    assert tax[0] == tax[1] == pytest.approx(0.038 * 20000.0)


def test_income_tax_includes_niit(tables):
    # High earner with a big realized gain: wages 180k + LTCG 100k -> MAGI 280k.
    # Investment income 100k, excess 80k -> NIIT = 3.8% x 80k = 3,040, and the
    # total decomposes with it included.
    r = taxes.income_tax(
        wages=np.array([180000.0]), pretax=np.array([0.0]), rmd=np.array([0.0]),
        conversions=np.array([0.0]), withdrawal_ordinary=np.array([0.0]),
        cash_interest=np.array([0.0]), dividends=np.array([0.0]),
        withdrawal_ltcg=np.array([100000.0]), withdrawal_penalty_base=np.array([0.0]),
        ss_benefits=np.array([0.0]), tables=tables, tables_eff=tables,
        infl=np.array([1.0]), state_rate=0.05,
    )
    assert r.niit[0] == pytest.approx(0.038 * 80000.0)
    assert r.total[0] == pytest.approx(
        r.federal[0] + r.niit[0] + r.state[0] + r.fica[0] + r.penalty[0])


def test_income_tax_conversion_raises_magi_for_niit(tables):
    # A Roth conversion is NOT investment income, but it raises MAGI — dragging
    # more of the year's gains over the unindexed threshold.
    def at_conversion(conv):
        return taxes.income_tax(
            wages=np.array([0.0]), pretax=np.array([0.0]), rmd=np.array([0.0]),
            conversions=np.array([conv]), withdrawal_ordinary=np.array([0.0]),
            cash_interest=np.array([0.0]), dividends=np.array([0.0]),
            withdrawal_ltcg=np.array([50000.0]), withdrawal_penalty_base=np.array([0.0]),
            ss_benefits=np.array([0.0]), tables=tables, tables_eff=tables,
            infl=np.array([1.0]), state_rate=0.0,
        ).niit[0]
    assert at_conversion(100000.0) == pytest.approx(0.0)        # MAGI 150k: none
    assert at_conversion(200000.0) == pytest.approx(0.038 * 50000.0)  # MAGI 250k: all 50k


def test_tables_follow_the_plan_year():
    y26, y27 = taxes.load_tax_tables(2026), taxes.load_tax_tables(2027)
    assert (y26.standard_deduction, y27.standard_deduction) == (16100, 16600)
    assert (y26.ss_wage_base, y27.ss_wage_base) == (184500, 192300)
    assert y27.ordinary_thresholds[:3].tolist() == [12800, 52025, 109125]
    # outside the published range: the nearest year, never an error
    assert taxes.load_tax_tables(2020) is y26
    assert taxes.load_tax_tables(2060) is taxes.load_tax_tables()


def test_every_table_year_is_well_formed():
    raw = taxes._raw_tax_data()["years"]
    for year in raw:
        t = taxes.load_tax_tables(int(year))
        for thresholds in (t.ordinary_thresholds, t.ltcg_thresholds):
            assert np.all(np.diff(thresholds) > 0) and np.isinf(thresholds[-1])
        surcharges = [c for _, c in t.irmaa_tiers]
        assert surcharges == sorted(surcharges)


def test_limits_and_tax_tables_cover_the_same_years():
    from fire_engine.contributions import _raw_limits
    assert set(_raw_limits()) == set(taxes._raw_tax_data()["years"])


def test_additional_medicare_tax_uses_an_unindexed_threshold(tables):
    below = taxes.fica_tax(np.array([200_000.0]), tables, 1.0)
    above = taxes.fica_tax(np.array([250_000.0]), tables, 1.0)
    assert above[0] - below[0] == pytest.approx(50_000 * (0.0145 + 0.009))
    # doubling the price level does not move the threshold
    infl2 = taxes.fica_tax(np.array([250_000.0]), tables, 2.0)
    assert infl2[0] == pytest.approx(250_000 * (0.062 + 0.0145) + 50_000 * 0.009)


def test_state_exempts_social_security_by_default(tables):
    args = (np.array([40_000.0]), np.array([0.0]), np.array([0.0]), np.array([30_000.0]),
            tables, tables, 1.0, 0.05)
    exempt = taxes.tax_on_income(*args)
    taxed = taxes.tax_on_income(*args, state_taxes_ss=True)
    assert taxed.federal[0] == exempt.federal[0]
    assert taxed.state[0] - exempt.state[0] == pytest.approx(0.05 * exempt.taxable_ss[0])


def test_senior_deduction_starts_at_65():
    from fire_engine import example_scenario, run
    from fire_engine.scenario import Account, AccountType
    s = example_scenario()
    s.profile.birth_year, s.retirement_age, s.sim.n_paths = 1962, 64, 1  # age 64 in 2026
    s.profile.state_tax_rate = 0.0
    s.social_security.haircut = 0.0
    s.accounts = [Account(type=AccountType.trad_ira, balance=3_000_000)]
    s.conversion_rule.kind = "fill_bracket"
    s.conversion_rule.bracket_top = "std_deduction"
    s.withdrawal_policy.bracket_top = "std_deduction"
    s.expense_streams, s.medical_streams, s.income_streams = [], [], []
    s.aca.enabled = False
    r = run(s, deterministic=True)
    real = r.conversions[0] / r.cum_inflation[0, :-1]
    assert real[0] == pytest.approx(16_100, rel=1e-6)
    assert real[1] == pytest.approx(16_100 + 2_050, rel=1e-6)
