"""Build the annual historical returns dataset from Shiller's ie_data.xls + FRED GS10.

Produces fire_engine/data/historical_annual.csv with calendar-year (January-to-
January) observations:

    year, stock_nominal, bond_nominal, inflation, stock_real, bond_real

and fire_engine/data/historical_meta.json — the dataset's provenance stamp
(version, year range, sources, bond splice year) that /health surfaces in the UI
and the frontend folds into its result-cache keys.

Sources and construction:
  - Stocks and CPI come from Shiller's U.S. Stock Markets 1871-Present
    spreadsheet (Real Total Return Price index, col J; CPI, col E). Shiller
    maintains both to the present.
  - Bonds use Shiller's Real Total Bond Returns index (col S) while it lasts —
    the series stops being updated (2022 as of this writing) — and are EXTENDED
    past its end with 10-year Treasury total returns constructed from FRED's
    GS10 constant-maturity yield: buy a 10-year par bond at January's yield,
    sell one year later at the next January's yield with 9 years remaining.
    This is the same construction Shiller uses for his own series in the GS10
    era, so the splice is methodologically continuous; the script prints the
    overlap error between the two constructions as a check.

Nominal returns are reconstructed as (1+real)*(1+inflation)-1 so all three
columns of a row are mutually consistent.

Usage:  python build_historical.py [path-to-ie_data.xls] [path-to-gs10.csv]
Missing files are downloaded (Yale / FRED). Bump DATASET_VERSION on every
refresh so cached results built on older data can't survive.
"""

from __future__ import annotations

import json
import sys
import urllib.request
from datetime import date
from pathlib import Path

import pandas as pd

SHILLER_URL = "http://www.econ.yale.edu/~shiller/data/ie_data.xls"
GS10_URL = "https://fred.stlouisfed.org/graph/fredgraph.csv?id=GS10"
DATA_DIR = Path(__file__).resolve().parents[1] / "fire_engine" / "data"
OUT_CSV = DATA_DIR / "historical_annual.csv"
OUT_META = DATA_DIR / "historical_meta.json"

# Bump on every data refresh: the frontend folds this into its result-cache
# keys, so results computed on the previous dataset are invalidated automatically.
DATASET_VERSION = 2

# Column positions in the "Data" sheet (header spans rows 0-7, data starts row 8)
COL_DATE = 0          # fractional date, 1871.01 = Jan 1871, 1871.1 = Oct 1871
COL_CPI = 4
COL_REAL_TR_PRICE = 9   # real total-return stock price index
COL_REAL_BOND_TR = 18   # real total-return bond index (starts at 1.0 in Jan 1871)

# Compare the GS10 construction against Shiller's own series over this many
# final overlap years — a splice-continuity check, printed at build time.
OVERLAP_YEARS = 10


def month_from_fractional(date_val: float) -> int:
    """Shiller encodes months as .01...12, where .1 means October."""
    frac = round((date_val - int(date_val)) * 100)
    return 10 if frac == 10 else frac


def gs10_annual_return(y0: float, y1: float) -> float:
    """Nominal Jan->Jan total return of a 10-year par Treasury bought at yield
    `y0` and sold one year later at yield `y1` with 9 years remaining — the
    standard constant-maturity construction (coupon + repricing)."""
    n = 9
    if y1 <= 1e-12:
        price1 = y0 * n + 1.0
    else:
        annuity = (1.0 - (1.0 + y1) ** -n) / y1
        price1 = y0 * annuity + (1.0 + y1) ** -n
    return y0 + price1 - 1.0


def load_gs10_january(csv_path: Path) -> dict[int, float]:
    """January GS10 yield (decimal) per year from a FRED CSV download."""
    gs = pd.read_csv(csv_path)
    date_col, val_col = gs.columns[0], gs.columns[1]
    gs[date_col] = pd.to_datetime(gs[date_col])
    gs[val_col] = pd.to_numeric(gs[val_col], errors="coerce")
    jan = gs[(gs[date_col].dt.month == 1) & gs[val_col].notna()]
    return {int(d.year): v / 100.0 for d, v in zip(jan[date_col], jan[val_col])}


def build(xls_path: Path, gs10_path: Path) -> tuple[pd.DataFrame, dict]:
    raw = pd.read_excel(xls_path, sheet_name="Data", header=None, skiprows=8)
    raw = raw[[COL_DATE, COL_CPI, COL_REAL_TR_PRICE, COL_REAL_BOND_TR]].copy()
    raw.columns = ["date", "cpi", "stock_tr_real", "bond_tr_real"]
    raw = raw.dropna(subset=["date"])
    raw["year"] = raw["date"].astype(float).astype(int)
    raw["month"] = raw["date"].astype(float).map(month_from_fractional)

    jan = raw[raw["month"] == 1].dropna(subset=["cpi", "stock_tr_real"])
    jan = jan.sort_values("year").set_index("year")
    gs10 = load_gs10_january(gs10_path)

    years: list[dict] = []
    bond_from_gs10: list[int] = []
    overlap: list[tuple[int, float, float]] = []  # (year, shiller_real, gs10_real)
    for y in jan.index[:-1]:
        if y + 1 not in jan.index:
            continue
        a, b = jan.loc[y], jan.loc[y + 1]
        inflation = b["cpi"] / a["cpi"] - 1.0
        stock_real = b["stock_tr_real"] / a["stock_tr_real"] - 1.0

        shiller_bond = (
            b["bond_tr_real"] / a["bond_tr_real"] - 1.0
            if pd.notna(a["bond_tr_real"]) and pd.notna(b["bond_tr_real"]) else None
        )
        gs10_bond = None
        if y in gs10 and (y + 1) in gs10:
            nominal = gs10_annual_return(gs10[y], gs10[y + 1])
            gs10_bond = (1.0 + nominal) / (1.0 + inflation) - 1.0

        if shiller_bond is not None:
            bond_real = shiller_bond
            if gs10_bond is not None:
                overlap.append((y, shiller_bond, gs10_bond))
        elif gs10_bond is not None:
            bond_real = gs10_bond
            bond_from_gs10.append(y)
        else:
            continue  # neither source covers this year: stop at the data's edge

        years.append(
            {
                "year": y,
                "stock_nominal": (1 + stock_real) * (1 + inflation) - 1,
                "bond_nominal": (1 + bond_real) * (1 + inflation) - 1,
                "inflation": inflation,
                "stock_real": stock_real,
                "bond_real": bond_real,
            }
        )

    df = pd.DataFrame(years).sort_values("year").reset_index(drop=True)
    assert df["year"].diff().dropna().eq(1).all(), "gap in the year sequence"

    # Cross-check: Shiller's bond total-return series vs an independent GS10
    # construction over the final overlap years. Also the accuracy proof for the
    # GS10 fallback, used only if Shiller's series ever stops updating again.
    crosscheck = None
    tail = overlap[-OVERLAP_YEARS:]
    if tail:
        diffs = [abs(s - g) for _, s, g in tail]
        mean_d, max_d = sum(diffs) / len(diffs), max(diffs)
        crosscheck = {"years": f"{tail[0][0]}-{tail[-1][0]}",
                      "bond_mean_abs_diff": round(mean_d, 6),
                      "bond_max_abs_diff": round(max_d, 6)}
        print(f"Bond cross-check, Shiller vs GS10 construction "
              f"({crosscheck['years']}): mean |diff| {mean_d:.4%}, max |diff| {max_d:.4%}")

    meta = {
        "dataset_version": DATASET_VERSION,
        "start_year": int(df["year"].min()),
        "end_year": int(df["year"].max()),
        "bond_gs10_from": (min(bond_from_gs10) if bond_from_gs10 else None),
        "bond_crosscheck": crosscheck,
        "built": date.today().isoformat(),
        "sources": {
            "stocks_cpi": "Shiller U.S. Stock Markets 1871-Present (shillerdata.com): "
                          "real total-return price index + CPI",
            "bonds": "Shiller real total bond returns (shillerdata.com); an independent "
                     "GS10 10y-Treasury total-return construction extends the series if "
                     "Shiller's stops, and cross-checks it where both exist",
        },
    }
    return df, meta


def fetch(url: str, dest: Path) -> Path:
    print(f"Downloading {url} ...")
    req = urllib.request.Request(url, headers={"User-Agent": "Mozilla/5.0"})
    with urllib.request.urlopen(req, timeout=60) as resp:
        dest.write_bytes(resp.read())
    return dest


def main() -> None:
    xls_path = Path(sys.argv[1]) if len(sys.argv) > 1 else fetch(SHILLER_URL, Path("ie_data.xls"))
    gs10_path = Path(sys.argv[2]) if len(sys.argv) > 2 else fetch(GS10_URL, Path("gs10.csv"))

    df, meta = build(xls_path, gs10_path)
    DATA_DIR.mkdir(parents=True, exist_ok=True)
    df.to_csv(OUT_CSV, index=False, float_format="%.6f")
    OUT_META.write_text(json.dumps(meta, indent=2) + "\n")

    real_cagr_stock = (1 + df["stock_real"]).prod() ** (1 / len(df)) - 1
    real_cagr_bond = (1 + df["bond_real"]).prod() ** (1 / len(df)) - 1
    print(f"Wrote {len(df)} years ({meta['start_year']}-{meta['end_year']}) to {OUT_CSV}")
    print(f"Bond returns from GS10 construction: "
          f"{meta['bond_gs10_from']}-{meta['end_year']}" if meta["bond_gs10_from"]
          else "Bond returns entirely from Shiller's series")
    print(f"Real CAGR  stocks: {real_cagr_stock:.3%}  bonds: {real_cagr_bond:.3%}")
    print(f"Mean inflation: {df['inflation'].mean():.3%}")
    print(f"Dataset version {meta['dataset_version']} — remember to bump "
          f"RESULT_CACHE_VERSION (server/main.py) and regenerate the golden test.")


if __name__ == "__main__":
    main()
