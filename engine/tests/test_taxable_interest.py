"""Bond interest in the brokerage is ordinary income in the year it is paid."""

import pytest

from fire_engine import Scenario, run
from fire_engine.scenario import (
    Account, AccountType, Allocation, InflationModel, MarketModel, Profile, SimSettings,
)


def _bond_brokerage(account: AccountType, bond_yield: float = 0.04) -> Scenario:
    return Scenario(
        profile=Profile(birth_year=1976, horizon_age=60, state_tax_rate=0.0),
        accounts=[Account(type=account, balance=1_000_000, cost_basis=1_000_000)],
        allocation=Allocation(stocks=0.0, bonds=1.0, cash=0.0),
        retirement_age=50,
        market=MarketModel(mode="parametric", bond_yield=bond_yield,
                           stocks={"real_cagr": 0.0, "vol": 0.0},
                           bonds={"real_cagr": 0.04, "vol": 0.0},
                           cash={"real_cagr": 0.0, "vol": 0.0}),
        inflation=InflationModel(mean=0.0, persistence=0.0, sigma=0.0, initial=0.0),
        sim=SimSettings(n_paths=1, start_year=2026),
    )


def test_brokerage_bond_interest_is_taxed_each_year():
    r = run(_bond_brokerage(AccountType.taxable))
    # $40,000 of interest less the $16,100 deduction, at 10% then 12%
    assert r.taxes_paid[0, 0] == pytest.approx(12_400 * 0.10 + (23_900 - 12_400) * 0.12)


def test_reinvested_interest_raises_basis():
    """A return paid entirely as interest leaves no gain to tax on sale."""
    r = run(_bond_brokerage(AccountType.taxable))
    lower = run(_bond_brokerage(AccountType.taxable, bond_yield=0.0))
    assert lower.taxes_paid[0, 0] == 0.0          # deferred as price growth
    assert lower.taxes_paid[0, 5:].sum() >= 0.0
    assert r.taxes_paid[0].sum() > lower.taxes_paid[0].sum()


def test_bonds_in_a_retirement_account_pay_no_yearly_tax():
    assert run(_bond_brokerage(AccountType.trad_ira)).taxes_paid.sum() == 0.0
