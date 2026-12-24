import { useState } from "react";
import { useShallow } from "zustand/react/shallow";
import { A } from "../../assumptions";
import { AccessibilityFanChart } from "../../components/charts";
import { Choice, Figures, Section, Working, fmtAbout, fmtPct } from "../../components/ui";
import { useFresh } from "../../components/useFresh";
import { PENALTY_FREE_AGE } from "../../constants";
import { fmtChance } from "../../format";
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

const DROPS = [
  { value: "0.2", label: "20%" }, { value: "0.35", label: "35%, like 2008" }, { value: "0.5", label: "50%, like the 1930s" },
];
const LENGTHS = [1, 2, 3, 5].map((n) => ({ value: String(n), label: n === 1 ? "1 year" : `${n} years` }));

export default function Bridge({ scenario: s, result, bridge }: {
  scenario: Scenario; result: SimulateResult; bridge: NonNullable<SimulateResult["bridge"]>;
}) {
  const st = useStore(useShallow((x) => ({
    axisMode: x.axisMode, crash: x.bridgecrash, crashKey: x.bridgecrashComputedKey, run: x.runBridgeCrash,
  })));
  const [drop, setDrop] = useState("0.35");
  const [years, setYears] = useState("2");
  const crash = useFresh(bridgeCrashKey(s, Number(drop), Number(years)), st.crashKey, st.crash, () => st.run(Number(drop), Number(years)));
  const have = bridge.at_retirement?.accessible_real ?? 0;
  const need = bridge.bridge_funding_total_real ?? 0;
  const draw = drawRate(s, result);
  return (
    <>
      <p className="fr-headline">
        The money you can reach lasts until 59½ in <strong>{fmtChance(1 - (bridge.bridge_break_rate ?? 0))}</strong> of futures.
      </p>
      <Figures items={[
        { label: "Reachable at retirement", value: fmtAbout(have), sub: need > 0 ? `${(have / need).toFixed(1)} times what you need` : undefined, info: A.bridgeLiquidAvailable },
        { label: `Needed for the first ${bridge.bridge_funding_years} years`, value: fmtAbout(need), sub: `with ${fmtAbout(bridge.bridge_funding_tax_real ?? 0)} of tax`, info: A.bridgeFunding },
        ...(draw != null ? [{ label: "Used each year", value: fmtPct(draw, 0), sub: "of the money you can reach", info: A.bridgeDrawRate }] : []),
      ]} />
      <Section title="Money you can reach without a penalty" info={A.bridgeConfidence}>
        <AccessibilityFanChart result={result} axisMode={st.axisMode} retirementAge={s.retirement_age} birthYear={s.profile.birth_year} />
      </Section>
      <Section title="If markets crash as you retire" info={A.bridgeCrash}>
        <div className="fr-crash">
          <div className="fr-crash-asks">
            <div><span>Stocks fall</span><Choice label="How far stocks fall" value={drop} options={DROPS} onChange={setDrop} /></div>
            <div><span>Over</span><Choice label="How long they fall" value={years} options={LENGTHS} onChange={setYears} /></div>
          </div>
          {crash?.has_bridge ? (
            <table className="table fr-crash-table">
              <thead><tr><th /><th className="is-number">Your plan</th><th className="is-number">With the crash</th></tr></thead>
              <tbody>
                {([
                  ["Success", crash.base_success, crash.stressed_success],
                  ["Runs out before 59½", crash.base_bridge_break_rate, crash.stressed_bridge_break_rate],
                  ["Has to pay a penalty", crash.base_early_penalty_rate, crash.stressed_early_penalty_rate],
                ] as const).map(([name, before, after]) => (
                  <tr key={name}><td>{name}</td><td className="is-number">{fmtChance(before)}</td><td className="is-number"><strong>{fmtChance(after)}</strong></td></tr>
                ))}
              </tbody>
            </table>
          ) : <Working />}
        </div>
      </Section>
    </>
  );
}
