"""Per-pool asset allocation (asset location) and the taxable rebalance-gain
charge introduced in schema v10.

Deterministic markets throughout: stocks compound at a fixed rate, bonds and
cash stay flat, zero vol/inflation/dividends unless a test says otherwise, so
every pool's growth reads straight off its own mix.
"""

import numpy as np
import pytest

from fire_engine import Scenario, run
from fire_engine.scenario import (
    Account, AccountType, Allocation, AllocationSegment, Income, InflationModel,
    MarketModel, PoolAllocationSegment, PoolAllocations, Profile, SimSettings,
)

ALL_STOCKS = Allocation(stocks=1.0, bonds=0.0, cash=0.0)
ALL_BONDS = Allocation(stocks=0.0, bonds=1.0, cash=0.0)
START_AGE = 50  # 2026 - 1976


def _market(stock_cagr=0.10, dividend_yield=0.0, bond_yield=0.0):
    return dict(
        market=MarketModel(mode="parametric",
                           stocks={"real_cagr": stock_cagr, "vol": 0.0},
                           bonds={"real_cagr": 0.0, "vol": 0.0},
                           cash={"real_cagr": 0.0, "vol": 0.0},
                           dividend_yield=dividend_yield),
        inflation=InflationModel(mean=0.0, persistence=0.0, sigma=0.0, initial=0.0),
    )


def _holder(accounts, *, allocation=ALL_STOCKS, state_tax_rate=0.0, horizon=60,
            **overrides) -> Scenario:
    """A retiree (from day one) holding static balances with no income or
    expenses, so each pool moves only through growth at its own mix."""
    base = dict(
        profile=Profile(birth_year=1976, horizon_age=horizon,
                        state_tax_rate=state_tax_rate),
        accounts=accounts,
        income=Income(gross_salary=0.0, real_growth=0.0, growth_mode="real"),
        retirement_age=50,
        expense_streams=[],
        allocation=allocation,
        sim=SimSettings(n_paths=2, start_year=2026),
        **_market(),
    )
    base.update(overrides)
    return Scenario(**base)


# ---------------------------------------------------------------- routing

def test_all_none_overrides_match_explicit_global_mix():
    """Explicit per-pool overrides equal to the global mix reproduce the
    no-override results exactly (back-compat: None == follow global)."""
    accounts = [
        Account(type=AccountType.taxable, balance=50000, cost_basis=30000),
        Account(type=AccountType.trad_401k, balance=80000),
        Account(type=AccountType.roth_ira, balance=40000, roth_contribution_basis=20000),
    ]
    plain = run(_holder(accounts))
    explicit = run(_holder(
        accounts,
        pool_allocations=PoolAllocations(taxable=ALL_STOCKS, trad=ALL_STOCKS,
                                         roth=ALL_STOCKS, hsa=ALL_STOCKS),
    ))
    np.testing.assert_array_equal(plain.net_worth, explicit.net_worth)
    for pool in ("taxable", "trad", "roth"):
        np.testing.assert_array_equal(plain.pools[pool], explicit.pools[pool])
    np.testing.assert_array_equal(plain.taxes_paid, explicit.taxes_paid)


def test_pools_grow_at_their_own_mix():
    """Taxable parked in bonds (flat) while the Roth stays in stocks (10%/yr):
    each pool compounds at its own return, not one shared blend."""
    accounts = [
        Account(type=AccountType.taxable, balance=100000, cost_basis=100000),
        Account(type=AccountType.roth_ira, balance=100000, roth_contribution_basis=100000),
    ]
    res = run(_holder(accounts, pool_allocations=PoolAllocations(taxable=ALL_BONDS)))
    taxable = res.pools["taxable"][0]
    roth = res.pools["roth"][0]
    assert taxable[-1] == pytest.approx(taxable[0], rel=1e-9)  # bonds: flat
    assert roth[-1] > roth[0] * 2.0                            # stocks: compounds


def test_dividends_follow_taxable_pool_stock_weight():
    """Qualified dividends key off the BROKERAGE pool's own stock weight — an
    all-bond brokerage throws no dividends even when the global mix is stocks."""
    accounts = [Account(type=AccountType.taxable, balance=100000, cost_basis=100000)]
    sc = _holder(accounts, pool_allocations=PoolAllocations(taxable=ALL_BONDS))
    sc = sc.model_copy(update=_market(dividend_yield=0.02))
    sc.market.bond_yield = 0.0
    res = run(sc)
    assert res.gross_income is not None
    np.testing.assert_allclose(res.gross_income, 0.0)


def test_pool_schedule_replaces_wholesale():
    """A later segment with taxable=None hands the pool back to the global
    allocation — segments replace the base wholesale, they don't merge."""
    accounts = [Account(type=AccountType.taxable, balance=100000, cost_basis=100000)]
    res = run(_holder(
        accounts,
        pool_allocations=PoolAllocations(taxable=ALL_BONDS),
        pool_allocation_schedule=[PoolAllocationSegment(start_age=55, pools=PoolAllocations())],
    ))
    taxable = res.pools["taxable"][0]
    idx_55 = 55 - START_AGE
    assert taxable[idx_55] == pytest.approx(taxable[0], rel=1e-9)  # bonds until 55
    assert taxable[-1] > taxable[idx_55] * 1.4                     # global stocks after


# ---------------------------------------------------------------- rebalance gains

def test_taxable_rebalance_realizes_gains_and_steps_up_basis():
    """De-risking the brokerage (all-stocks -> all-bonds) sells the whole pool:
    the unrealized gain is realized as LTCG that year, and the stepped-up basis
    means a second shift realizes nothing."""
    accounts = [Account(type=AccountType.taxable, balance=100000, cost_basis=50000)]
    res = run(_holder(
        accounts,
        **_market(stock_cagr=0.0),  # flat stocks: balance stays 100k, gain stays 50k
        pool_allocation_schedule=[
            PoolAllocationSegment(start_age=55, pools=PoolAllocations(taxable=ALL_BONDS)),
            PoolAllocationSegment(start_age=57, pools=PoolAllocations(taxable=ALL_STOCKS)),
        ],
    ))
    gains = res.rebalance_gains[0]
    idx_55 = 55 - START_AGE
    idx_57 = 57 - START_AGE
    assert gains[idx_55] == pytest.approx(50000.0)      # full 50k gain realized
    assert gains[idx_57] == pytest.approx(0.0)          # basis stepped up: nothing left
    other = np.delete(gains, [idx_55, idx_57])
    np.testing.assert_allclose(other, 0.0)


def test_global_glidepath_also_pays_the_charge():
    """When the brokerage follows the global allocation, a glidepath step is no
    longer a free rebalance — the turnover realizes gains too."""
    accounts = [Account(type=AccountType.taxable, balance=100000, cost_basis=50000)]
    res = run(_holder(
        accounts,
        **_market(stock_cagr=0.0),
        allocation_schedule=[AllocationSegment(start_age=55, allocation=ALL_BONDS)],
    ))
    idx_55 = 55 - START_AGE
    assert res.rebalance_gains[0][idx_55] == pytest.approx(50000.0)


def test_partial_shift_charges_only_the_turnover():
    """A 100/0 -> 60/40 step sells 40% of the pool: gain = 40% x gain fraction."""
    accounts = [Account(type=AccountType.taxable, balance=100000, cost_basis=50000)]
    res = run(_holder(
        accounts,
        **_market(stock_cagr=0.0),
        pool_allocation_schedule=[PoolAllocationSegment(
            start_age=55,
            pools=PoolAllocations(taxable=Allocation(stocks=0.6, bonds=0.4, cash=0.0)))],
    ))
    idx_55 = 55 - START_AGE
    # 40% turnover x 50% gain fraction x 100k balance = 20k realized
    assert res.rebalance_gains[0][idx_55] == pytest.approx(20000.0)


def test_tax_advantaged_pools_rebalance_free():
    """Shifting the mix inside traditional/Roth/HSA realizes nothing."""
    accounts = [
        Account(type=AccountType.trad_401k, balance=100000),
        Account(type=AccountType.roth_ira, balance=50000, roth_contribution_basis=10000),
    ]
    res = run(_holder(
        accounts,
        allocation_schedule=[AllocationSegment(start_age=55, allocation=ALL_BONDS)],
    ))
    np.testing.assert_allclose(res.rebalance_gains, 0.0)


def test_year_zero_mix_is_free():
    """A pool override that differs from the global mix at t=0 is the starting
    position, not a trade — no charge in the first year."""
    accounts = [Account(type=AccountType.taxable, balance=100000, cost_basis=50000)]
    res = run(_holder(
        accounts,
        **_market(stock_cagr=0.0),
        pool_allocations=PoolAllocations(taxable=ALL_BONDS),
    ))
    np.testing.assert_allclose(res.rebalance_gains, 0.0)


def test_rebalance_gain_is_taxed_as_ltcg():
    """The realized gain flows through the tax engine: with a state income tax,
    the switch year owes more than the flat years around it."""
    accounts = [Account(type=AccountType.taxable, balance=400000, cost_basis=100000)]
    res = run(_holder(
        accounts,
        state_tax_rate=0.05,
        **_market(stock_cagr=0.0),
        allocation_schedule=[AllocationSegment(start_age=55, allocation=ALL_BONDS)],
    ))
    idx_55 = 55 - START_AGE
    taxes = res.taxes_paid[0]
    assert taxes[idx_55] > 0.0
    assert taxes[idx_55] > taxes[idx_55 - 1]
    assert taxes[idx_55] > taxes[idx_55 + 1]
