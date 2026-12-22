"""Market path generation.

Two modes:
- parametric: IID lognormal real returns per asset (calibrated so the geometric
  mean equals the entered real CAGR) combined with AR(1) inflation.
- bootstrap (default): stationary block bootstrap (Politis-Romano, geometric
  block lengths) over joint annual rows (stock real, bond real, inflation) from
  the Shiller dataset (1871 to the latest built year; see historical_meta.json).
  Sampling rows jointly preserves stock-bond-inflation cross-correlation and
  within-block serial structure.

Cash has no historical series in the dataset; its nominal return is modeled as
inflation + cash real CAGR in both modes, never below zero (see ASSUMPTIONS.md).

Scheduled crash events REPLACE the sampled return in their year (deterministic
stress overlay; random crashes are deliberately not modeled to avoid double-
counting against historically calibrated returns).
"""

from __future__ import annotations

import csv
import json
from collections.abc import Iterator
from dataclasses import dataclass, fields
from pathlib import Path

import numpy as np

from .scenario import EventKind, Scenario

DATA_DIR = Path(__file__).parent / "data"


@dataclass
class MarketPaths:
    """Nominal annual returns and inflation, shape (n_paths, n_years).

    cum_inflation has shape (n_paths, n_years + 1): cum_inflation[:, t] converts
    year-t (start-of-year) dollars to today's dollars; index 0 is 1.0.
    """

    stock: np.ndarray
    bond: np.ndarray
    cash: np.ndarray
    inflation: np.ndarray
    cum_inflation: np.ndarray
    # Standard-normal shocks (n_paths, n_years) shared across income streams that
    # carry volatility; each stream scales it by its own sigma. None = no income
    # noise (deterministic mode, or no variable streams). See engine wages calc.
    income_z: np.ndarray | None = None

    @property
    def n_paths(self) -> int:
        return self.stock.shape[0]

    @property
    def n_years(self) -> int:
        return self.stock.shape[1]

    def blocks(self, size: int) -> Iterator[MarketPaths]:
        """The same paths, at most `size` at a time. No path affects another, so running
        the blocks in turn gives the same answers (to within the year solver's tolerance)
        in far less memory."""
        for start in range(0, self.n_paths, size):
            yield MarketPaths(**{
                f.name: None if (a := getattr(self, f.name)) is None
                else np.asfortranarray(a[start:start + size])
                for f in fields(self)})


_historical_cache: dict[str, np.ndarray] | None = None
_meta_cache: dict | None = None


def historical_meta() -> dict:
    """The bundled dataset's provenance stamp (version, year range, sources,
    bond cross-check) written by scripts/build_historical.py. Surfaced in /health
    so the UI shows where the numbers come from, and so the dataset_version can
    fold into the result-cache key — a data refresh then invalidates old results.
    Falls back to a minimal stamp derived from the CSV if the meta file is absent."""
    global _meta_cache
    if _meta_cache is None:
        meta_path = DATA_DIR / "historical_meta.json"
        if meta_path.exists():
            _meta_cache = json.loads(meta_path.read_text())
        else:
            lo, hi = _year_range_from_csv()
            _meta_cache = {"dataset_version": 1, "start_year": lo, "end_year": hi}
    return _meta_cache


def _historical_rows() -> list[dict[str, str]]:
    with (DATA_DIR / "historical_annual.csv").open(encoding="utf-8") as f:
        return list(csv.DictReader(f))


def _year_range_from_csv() -> tuple[int, int]:
    years = [int(r["year"]) for r in _historical_rows()]
    return min(years), max(years)


def historical_year_range() -> tuple[int, int]:
    """First and last calendar year in the bundled historical dataset — surfaced
    in /health so the UI can show the data's provenance where trust is formed."""
    meta = historical_meta()
    return int(meta["start_year"]), int(meta["end_year"])


def load_historical() -> dict[str, np.ndarray]:
    global _historical_cache
    if _historical_cache is None:
        rows = _historical_rows()
        _historical_cache = {
            key: np.array([float(r[key]) for r in rows])
            for key in ("stock_real", "bond_real", "inflation")
        }
    return _historical_cache


def historical_real_cagr(series: str) -> float:
    """Geometric average real return of "stock_real" or "bond_real" over all history."""
    return float(np.expm1(np.mean(np.log1p(load_historical()[series]))))


def _ar1_inflation(scenario: Scenario, n_paths: int, n_years: int,
                   rng: np.random.Generator) -> np.ndarray:
    m = scenario.inflation
    if m.sigma == 0.0 and m.persistence == 0.0:
        return np.full((n_paths, n_years), m.mean)
    pi = np.empty((n_paths, n_years))
    prev = np.full(n_paths, m.initial)
    eps = rng.normal(0.0, m.sigma, size=(n_paths, n_years))
    for t in range(n_years):
        prev = m.mean + m.persistence * (prev - m.mean) + eps[:, t]
        pi[:, t] = prev
    return pi


def _lognormal_real(cagr: float, vol: float, size: tuple[int, int],
                    rng: np.random.Generator) -> np.ndarray:
    """IID real returns whose geometric mean is `cagr`."""
    if vol == 0.0:
        return np.full(size, cagr)
    sigma_log = vol / (1.0 + cagr)
    return np.exp(rng.normal(np.log1p(cagr), sigma_log, size=size)) - 1.0


def _stationary_bootstrap_indices(n_obs: int, n_paths: int, n_years: int,
                                  mean_block: float, rng: np.random.Generator) -> np.ndarray:
    """Index matrix (n_paths, n_years) into the historical series: geometric
    block lengths with mean `mean_block`, wrapping at the series end."""
    p_new = 1.0 / max(mean_block, 1.0)
    new_block = rng.random((n_paths, n_years)) < p_new
    new_block[:, 0] = True
    starts = rng.integers(0, n_obs, size=(n_paths, n_years))
    idx = np.empty((n_paths, n_years), dtype=np.int64)
    current = starts[:, 0]
    for t in range(n_years):
        current = np.where(new_block[:, t], starts[:, t], (current + 1) % n_obs)
        idx[:, t] = current
    return idx


# Far beyond any real plan. They keep a mistyped age or trial count from using up the
# computer's memory.
MAX_YEARS = 130
MAX_PATHS = 100_000


def _check_size(n_paths: int, n_years: int) -> None:
    if n_years > MAX_YEARS:
        raise ValueError(f"invalid scenario: the plan covers {n_years:,} years; check the "
                         f"birth year and the horizon age (at most {MAX_YEARS} years)")
    if n_paths > MAX_PATHS:
        raise ValueError(f"invalid scenario: {n_paths:,} trials is too many "
                         f"(at most {MAX_PATHS:,})")


def sample_paths(scenario: Scenario, n_paths: int | None = None,
                 deterministic: bool = False) -> MarketPaths:
    """Generate market paths for a scenario.

    deterministic=True returns a single zero-variance path at the entered real
    CAGRs and mean inflation (used for Coast FIRE and simple projections).
    """
    n_years = scenario.n_years
    _check_size(1 if deterministic else n_paths or scenario.sim.n_paths, n_years)
    rng = np.random.default_rng(scenario.sim.seed)
    market = scenario.market

    if deterministic:
        n_paths = 1
        inflation = np.full((1, n_years), scenario.inflation.mean)
        stock_real = np.full((1, n_years), market.stocks.real_cagr)
        bond_real = np.full((1, n_years), market.bonds.real_cagr)
    else:
        n_paths = n_paths or scenario.sim.n_paths
        inflation = _ar1_inflation(scenario, n_paths, n_years, rng)
        if market.mode == "parametric":
            stock_real = _lognormal_real(market.stocks.real_cagr, market.stocks.vol,
                                         (n_paths, n_years), rng)
            bond_real = _lognormal_real(market.bonds.real_cagr, market.bonds.vol,
                                        (n_paths, n_years), rng)
        else:
            hist = load_historical()
            n_obs = len(hist["inflation"])
            idx = _stationary_bootstrap_indices(n_obs, n_paths, n_years,
                                                market.bootstrap_mean_block, rng)
            stock_real = hist["stock_real"][idx]
            bond_real = hist["bond_real"][idx]
            inflation = hist["inflation"][idx]  # joint rows: keep historical inflation
            if market.bootstrap_mean_shift:
                for name, series, target in (
                        ("stock_real", stock_real, market.stocks.real_cagr),
                        ("bond_real", bond_real, market.bonds.real_cagr)):
                    hist_cagr = historical_real_cagr(name)
                    # rescale growth factors, so the geometric mean lands on target
                    series[:] = (1 + series) * (1 + target) / (1 + hist_cagr) - 1

    stock, bond, cash = _nominal_returns(scenario, stock_real, bond_real, inflation)

    # Crash events replace that year's sampled returns.
    for event in scenario.events:
        if event.kind is EventKind.crash:
            t = scenario.event_year_index(event)
            if 0 <= t < n_years:
                if event.stock_return is not None:
                    stock[:, t] = event.stock_return
                if event.bond_return is not None:
                    bond[:, t] = event.bond_return

    # Per-path income shocks for any volatile income streams (engine applies the
    # per-stream sigma). Deterministic projections stay noise-free.
    income_z = None if deterministic else rng.standard_normal((stock.shape[0], n_years))
    return _market_paths(stock, bond, cash, inflation, income_z)


def historical_cohorts(scenario: Scenario) -> tuple[np.ndarray, MarketPaths]:
    """The plan lived through actual history: one path per calendar start year
    with a complete record, returns and inflation in the order they happened.

    Returns the first calendar year of each path and the paths. Crash events and the
    mean shift are left out, because these are the real years.
    """
    hist = load_historical()
    n_years = scenario.n_years
    n_cohorts = max(len(hist["inflation"]) - n_years + 1, 0)
    idx = np.arange(n_cohorts)[:, None] + np.arange(n_years)[None, :]
    inflation = hist["inflation"][idx]
    returns = _nominal_returns(scenario, hist["stock_real"][idx], hist["bond_real"][idx],
                               inflation)
    first_years = historical_meta()["start_year"] + np.arange(n_cohorts)
    return first_years, _market_paths(*returns, inflation)


def _nominal_returns(scenario: Scenario, stock_real: np.ndarray, bond_real: np.ndarray,
                     inflation: np.ndarray) -> tuple[np.ndarray, np.ndarray, np.ndarray]:
    stock = (1 + stock_real) * (1 + inflation) - 1
    bond = (1 + bond_real) * (1 + inflation) - 1
    # A savings balance does not shrink when prices fall: floor its return at zero.
    cash = np.maximum((1 + scenario.market.cash.real_cagr) * (1 + inflation) - 1, 0.0)
    return stock, bond, cash


def _market_paths(stock: np.ndarray, bond: np.ndarray, cash: np.ndarray,
                  inflation: np.ndarray, income_z: np.ndarray | None = None) -> MarketPaths:
    cum = np.ones((stock.shape[0], stock.shape[1] + 1))
    np.cumprod(1 + inflation, axis=1, out=cum[:, 1:])
    # Stored by year (Fortran order): the engine reads one year at a time.
    by_year = np.asfortranarray
    return MarketPaths(stock=by_year(stock), bond=by_year(bond), cash=by_year(cash),
                       inflation=by_year(inflation), cum_inflation=by_year(cum),
                       income_z=None if income_z is None else by_year(income_z))
