import { useState } from "react";
import { useShallow } from "zustand/react/shallow";
import { A } from "../../assumptions";
import { AccessibilityFanChart, HistogramChart } from "../../components/charts";
import { Collapsible, Field, Figures, NumberInput, Section, Working, fmtAbout, fmtPct } from "../../components/ui";
import { PENALTY_FREE_AGE } from "../../constants";
import { median } from "../../math";
import { bridgeCrashKey, useStore } from "../../store";
import type { Scenario, SimulateResult } from "../../types";

/** The share of reachable money taken each year before 59½, on average. Each year counts for
 *  at most all of it, so the year the money is used up on purpose cannot swamp the rest. */
function drawRate(s: Scenario, result: SimulateResult): number | null {
  const reachable = result.accessibility_fan?.p50;
  if (!reachable) return null;
  const rates: number[] = [];
  result.ages.forEach((age, k) => {
    if (age < s.retirement_age || age >= PENALTY_FREE_AGE) return;
    const taken = Object.values(result.withdrawals_real ?? {}).reduce((a, v) => a + (v?.[k] ?? 0), 0);
    // year-end balances, so what a year can use is what the one before it left
    const had = reachable[Math.max(k - 1, 0)] ?? 0;
    if (had > 0) rates.push(Math.min(taken / had, 1));
  });
  return rates.length ? rates.reduce((a, b) => a + b, 0) / rates.length : null;
}

export default function Bridge({ scenario: s, result, bridge }: {
  scenario: Scenario; result: SimulateResult; bridge: NonNullable<SimulateResult["bridge"]>;
}) {
  const { axisMode, raw, computed, loading, run } = useStore(useShallow((st) => ({
    axisMode: st.axisMode, raw: st.bridgecrash, computed: st.bridgecrashComputedKey, loading: st.bridgecrashLoading, run: st.runBridgeCrash,
  })));
  const [drop, setDrop] = useState(0.35);
  const [years, setYears] = useState(2);
  const crash = computed === bridgeCrashKey(s, drop, years) ? raw : null;
  const have = bridge.at_retirement?.accessible_real ?? 0;
  const need = bridge.bridge_funding_total_real ?? 0;
  const draw = drawRate(s, result);
  const marker = axisMode === "age" ? s.retirement_age : s.profile.birth_year + s.retirement_age;
  const lowest = bridge.min_accessible_real ?? [];
  const change = (before: number, after: number) => `from ${fmtPct(before, 0)}, ${after >= before ? "+" : ""}${fmtPct(after - before, 0)}`;
  return (
    <>
      <Figures items={[
        { label: "Money Lasts To 59½", value: fmtPct(1 - (bridge.bridge_break_rate ?? 0), 0), sub: "of futures, without a penalty", info: A.bridgeHolds },
        { label: `Needed For The First ${bridge.bridge_funding_years} Years`, value: fmtAbout(need), sub: `with ${fmtAbout(bridge.bridge_funding_tax_real ?? 0)} of tax`, info: A.bridgeFunding },
        { label: "Reachable At Retirement", value: fmtAbout(have), sub: need > 0 ? `${(have / need).toFixed(1)}× what you need` : undefined, info: A.bridgeLiquidAvailable },
        ...(draw != null ? [{ label: "Used Each Year", value: fmtPct(draw, 0), sub: "of the money you can reach", info: A.bridgeDrawRate }] : []),
      ]} />
      <Section title="Money You Can Reach Without A Penalty" info={A.bridgeConfidence}>
        <AccessibilityFanChart result={result} axisMode={axisMode} retirementMarker={marker} retirementAge={s.retirement_age} birthYear={s.profile.birth_year} />
      </Section>
      <Section title="If Markets Crash As You Retire" info={A.bridgeCrash}
        actions={<button type="button" onClick={() => run(drop, years)} disabled={loading}>{loading ? "Working…" : "Run The Test"}</button>}>
        <div className="fields">
          <Field label="Stocks Fall">
            <select value={String(drop)} onChange={(e) => setDrop(Number(e.target.value))}>
              <option value="0.2">20%</option>
              <option value="0.35">35%, Like 2008</option>
              <option value="0.5">50%, Like The 1930s</option>
            </select>
          </Field>
          <Field label="Over"><NumberInput lazy value={years} step={1} min={1} max={5} suffix="years" onChange={(v) => setYears(Math.round(v))} /></Field>
        </div>
        {loading ? <Working /> : crash?.has_bridge && <Figures items={[
          { label: "Success", value: fmtPct(crash.stressed_success, 0), sub: change(crash.base_success, crash.stressed_success) },
          { label: "Runs Out Before 59½", value: fmtPct(crash.stressed_bridge_break_rate, 0), sub: change(crash.base_bridge_break_rate, crash.stressed_bridge_break_rate) },
          { label: "Has To Pay A Penalty", value: fmtPct(crash.stressed_early_penalty_rate, 0), sub: change(crash.base_early_penalty_rate, crash.stressed_early_penalty_rate) },
        ]} />}
      </Section>
      {lowest.length > 0 && <Collapsible title="How Low It Gets" info={A.bridgeMinAccessible}>
        <HistogramChart values={lowest} unit="money" color="rgba(63,185,80,0.5)" title=""
          markers={[{ value: median(lowest), label: `Middle ${fmtAbout(median(lowest))}` }]} bins={{ start: 0, size: 50000, end: 500000 }} clampOverflow
          xTitle="Lowest reachable balance before 59½ ($500k and more together)" />
      </Collapsible>}
    </>
  );
}
