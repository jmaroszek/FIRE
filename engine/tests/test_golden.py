"""Golden-scenario regression test: catches ACCIDENTAL math drift.

The unit tests prove individual rules; this test freezes the end-to-end output
of the example scenario at the default seed. Any engine change that moves these
numbers — a refactor that reorders float ops, an off-by-one in the annual loop,
a data-file edit — fails here even when every unit test still passes.

When the change is DELIBERATE (a modeling improvement or a tax-data refresh):
  1. bump RESULT_CACHE_VERSION in server/main.py (and/or CACHE_VERSION in
     src/simCache.ts) so stale cached results can't survive the change, then
  2. regenerate the golden file:  python engine/tests/test_golden.py
A golden diff without a version bump means users would silently see old math.
"""

import json
from pathlib import Path

import pytest

from fire_engine import example_scenario, run
from fire_engine import metrics as m

GOLDEN_FILE = Path(__file__).parent / "golden_example.json"


def _key_metrics() -> dict:
    """A curated, seed-stable slice of the example scenario's summary."""
    result = run(example_scenario())
    s = m.summarize(result)
    fan_real_p50 = s["fan"]["real"]["p50"]
    return {
        "success_rate": s["success_rate"],
        "success_ci_lo": s["success_ci"]["lo"],
        "success_ci_hi": s["success_ci"]["hi"],
        "fan_real_p50_first": fan_real_p50[0],
        "fan_real_p50_mid": fan_real_p50[len(fan_real_p50) // 2],
        "fan_real_p50_last": fan_real_p50[-1],
        "lifetime_tax_median_real": s["lifetime_tax"]["median_real"],
        "lifetime_tax_effective_rate": s["lifetime_tax"]["effective_rate"],
        "trad_median_last": s["pool_medians_real"]["trad"][-1],
        "roth_median_last": s["pool_medians_real"]["roth"][-1],
        "ladder_rungs": len(s["ladder_schedule"]),
        "first_conversion_real": (s["ladder_schedule"][0]["amount_real"]
                                  if s["ladder_schedule"] else 0.0),
        "rmd_rows": len(s["rmd_schedule"]),
        "bridge_fail_rate": s["bridge"].get("bridge_fail_rate", 0.0),
        "ss_estimated_monthly_at_fra": s["ss_estimated_monthly_at_fra"],
    }


def test_golden_example_scenario():
    assert GOLDEN_FILE.exists(), (
        "golden file missing — generate it with: python engine/tests/test_golden.py")
    golden = json.loads(GOLDEN_FILE.read_text())
    actual = _key_metrics()
    assert set(actual) == set(golden), "metric set changed — regenerate the golden file"
    for key, want in golden.items():
        got = actual[key]
        if isinstance(want, int):
            assert got == want, f"{key}: {got} != golden {want}"
        else:
            assert got == pytest.approx(want, rel=1e-9, abs=1e-9), (
                f"{key}: {got} != golden {want} — deliberate change? bump the "
                f"result-cache version and regenerate (see module docstring)")


if __name__ == "__main__":
    GOLDEN_FILE.write_text(json.dumps(_key_metrics(), indent=2) + "\n")
    print(f"wrote {GOLDEN_FILE}")
