"""Whole cases worked by hand from the published 2027 figures.

Every expected number is written out from the source (IRS, SSA, CMS), not from the
engine, so a wrong table entry or a rule applied in the wrong order shows up here.
"""

import numpy as np
import pytest

from fire_engine import taxes
from fire_engine.engine import run, sepp_payment_rate
from fire_engine.health_costs import aca_subsidy
from fire_engine.scenario import Scenario
from fire_engine.social_security import pia_from_aime

T27 = taxes.load_tax_tables(2027)


def one(x):
    return np.array([float(x)])


def test_worker_paycheck():
    # $250,000 of wages, $25,500 into a traditional 401(k).
    tax = taxes.income_tax(
        wages=one(250_000), pretax=one(25_500), rmd=one(0), conversions=one(0),
        withdrawal_ordinary=one(0), cash_interest=one(0), dividends=one(0),
        withdrawal_ltcg=one(0), withdrawal_penalty_base=one(0), ss_benefits=one(0),
        tables=T27, tables_eff=T27, infl=1.0, state_rate=0.0)
    # Taxable: 250,000 - 25,500 - 16,600 = 207,900
    # 10% of 12,800 + 12% of 39,225 + 22% of 57,100 + 24% of 98,775
    assert tax.federal[0] == pytest.approx(1_280 + 4_707 + 12_562 + 23_706)
    # 6.2% of 192,300 + 1.45% of 250,000 + 0.9% of the last 50,000
    assert tax.fica[0] == pytest.approx(11_922.60 + 3_625 + 450)


def test_retiree_with_social_security_conversion_and_gains():
    # Age 65+: $24,000 of benefits, $40,000 converted, $20,000 of long-term gains.
    from dataclasses import replace
    senior = replace(T27, standard_deduction=16_600 + 2_100)
    tax = taxes.tax_on_income(one(40_000), one(20_000), one(0), one(24_000),
                              T27, senior, 1.0, state_rate=0.05)
    # Provisional income 72,000 is far above 34,000, so 85% of benefits is taxed.
    assert tax.taxable_ss[0] == pytest.approx(20_400)
    # Ordinary taxable: 60,400 - 18,700 = 41,700, taxed 10% on 12,800, 12% on 28,900.
    # Gains sit on top: 9,350 reach the 0% limit of 51,050, the other 10,650 pay 15%.
    assert tax.federal[0] == pytest.approx(1_280 + 3_468 + 1_597.50)
    # The state taxes the same income without the benefits: 5% of 61,700 - 20,400.
    assert tax.state[0] == pytest.approx(2_065)


@pytest.mark.parametrize("magi, credit", [
    # 40,000 / 15,960 = 250.63% of the poverty line; 8.68% of income is expected.
    (40_000, 10_500 - 40_000 * (0.0866 + 0.0156 * (40_000 / 15_960 - 2.5) / 0.5)),
    (63_840, 10_500 - 0.1022 * 63_840),  # exactly 400%: still eligible
    (63_841, 0.0),  # one dollar more loses it all
])
def test_marketplace_credit(magi, credit):
    got = aca_subsidy(one(magi), one(15_960), one(10_500), one(10_500),
                      "current_law", T27.aca_applicable_pct)
    assert got[0] == pytest.approx(credit, abs=0.01)


def test_social_security_benefit():
    # 90% of 1,340 + 32% of (8,000 - 1,340)
    assert pia_from_aime(8_000, T27) == pytest.approx(3_337.20)


def test_medicare_surcharge_tiers():
    # 12 x (Part B + Part D), 2027 single filer
    assert T27.irmaa_tiers[0] == pytest.approx((112_000, 12 * 99.10))
    assert T27.irmaa_tiers[2] == pytest.approx((177_000, 12 * 399.00))


def test_salt_cap_phaseout():
    # 2027 cap 40,804, less 30% of income above 510,050
    assert taxes.salt_cap(2027, 100_000) == pytest.approx(40_804)
    assert taxes.salt_cap(2027, 600_000) == pytest.approx(40_804 - 26_985)


def test_72t_matches_the_irs_example():
    # irs.gov, Substantially equal periodic payments, Q&A 7: age 50, $400,000, 4%.
    assert 400_000 * sepp_payment_rate(50, 0.04) == pytest.approx(21_102, abs=1)


def _plain_tax(withdrawal: float, benefits: float) -> float:
    """2027 federal tax at 65+ on a traditional withdrawal plus benefits, written
    out with no engine code."""
    provisional = withdrawal + benefits / 2
    if provisional <= 25_000:
        taxed_benefits = 0.0
    elif provisional <= 34_000:
        taxed_benefits = min(benefits / 2, (provisional - 25_000) / 2)
    else:
        taxed_benefits = min(0.85 * benefits,
                             0.85 * (provisional - 34_000) + min(benefits / 2, 4_500))
    income = max(withdrawal + taxed_benefits - 18_700, 0.0)
    tax, floor = 0.0, 0.0
    for rate, top in ((0.10, 12_800), (0.12, 52_025), (0.22, 109_125), (0.24, 208_325)):
        tax += rate * max(min(income, top) - floor, 0.0)
        floor = top
    return tax


@pytest.mark.parametrize("spending", [40_000, 70_000, 120_000])
def test_engine_year_balances_to_the_dollar(spending):
    # A 68-year-old in 2027 living on benefits and one traditional account.
    result = run(Scenario.model_validate({
        "profile": {"birth_year": 1959, "horizon_age": 70, "state_tax_rate": 0.0},
        "income": {"gross_salary": 0},
        "retirement_age": 67,
        "accounts": [{"name": "IRA", "type": "trad_ira", "balance": 2_000_000}],
        "expense_streams": [{"name": "All", "annual": spending, "essential": True}],
        "social_security": {"monthly_at_fra": 2_000, "claiming_age": 67},
        "aca": {"enabled": False}, "irmaa": {"enabled": False},
        "conversion_rule": {"kind": "none"},
        "sim": {"n_paths": 8, "start_year": 2027},
    }))
    drawn = result.withdrawals["trad"][:, 0]
    tax = result.taxes_paid[:, 0]
    infl = result.cum_inflation[:, 0]
    np.testing.assert_allclose(infl, 1.0)
    for w, paid in zip(drawn, tax):
        assert paid == pytest.approx(_plain_tax(w, 24_000), abs=2)
        assert w + 24_000 - paid == pytest.approx(spending, abs=2)
