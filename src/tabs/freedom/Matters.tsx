import { useShallow } from "zustand/react/shallow";
import { A } from "../../assumptions";
import { Section, Working } from "../../components/ui";
import { useFresh } from "../../components/useFresh";
import { fmtChance, fmtPct } from "../../format";
import { isRetired } from "../../stage";
import { sensitivityKey, surfaceKey, useStore } from "../../store";
import { averageSpending, retireAt } from "../../timeline";
import type { Scenario } from "../../types";
import Levers from "./Levers";
import TradeOff from "./TradeOff";
import { leversOf, spendTimes, type Lever } from "./explore";

/** The one row worth reading first: what helps most when short of the target, else what hurts most. */
function finding(levers: Lever[], base: number, target: number): string {
  if (!levers.length) return "No single input changes your result much.";
  const byWorst = [...levers].sort((a, b) => a.worse.success - b.worse.success)[0];
  if (base < target) {
    const best = [...levers].filter((l) => l.yours).sort((a, b) => b.better.success - a.better.success)[0];
    if (best && best.better.success > base) {
      return `${best.subject} ${best.better.change} would help most, from ${fmtChance(base)} to ${fmtChance(best.better.success)}.`;
    }
  }
  return byWorst.worse.success >= target ? `Your plan holds up. No single change here takes it below ${fmtPct(target, 0)}.`
    : `${byWorst.subject} ${byWorst.worse.change} would hurt most, from ${fmtChance(base)} to ${fmtChance(byWorst.worse.success)}.`;
}

export default function Matters({ scenario: s }: { scenario: Scenario }) {
  const st = useStore(useShallow((x) => ({
    axisMode: x.axisMode, result: x.result, setScenario: x.setScenario,
    surface: x.surface, surfaceKey: x.surfaceComputedKey, runSurface: x.runSurface,
    sensitivity: x.sensitivity, sensitivityKey: x.sensitivityComputedKey, runSensitivity: x.runSensitivity,
  })));
  const retired = isRetired(s);
  const surface = useFresh(retired ? null : surfaceKey(s), st.surfaceKey, st.surface, st.runSurface);
  const sensitivity = useFresh(sensitivityKey(s), st.sensitivityKey, st.sensitivity, st.runSensitivity);
  const target = s.sim.success_threshold;
  const { levers, barely } = sensitivity ? leversOf(sensitivity, retired) : { levers: [], barely: [] };
  return (
    <>
      {sensitivity && <p className="fr-headline">{finding(levers, sensitivity.base_success, target)}</p>}
      <Section title="How much each input moves the result" info={A.tornado}>
        {sensitivity ? <>
          <Levers levers={levers} base={sensitivity.base_success} />
          {barely.length > 0 && <p className="fr-caption">
            {levers.length ? "Hardly matters here" : "Changed alone, none of these moves it by even half a point"}: {barely.join(", ").toLowerCase()}.
          </p>}
        </> : <Working />}
      </Section>
      {!retired && <Section title="Retire earlier or spend more" info={A.surface}>
        {surface ? <TradeOff surface={surface} plan={s.retirement_age} planRate={st.result?.success_ci.rate} yearly={averageSpending(s, s.retirement_age, s.retirement_age)}
          min={s.sim.start_year - s.profile.birth_year + 1} label={(age) => (st.axisMode === "age" ? age : age + s.profile.birth_year)}
          onUse={(age, scale) => st.setScenario(retireAt(spendTimes(s, scale), age))} /> : <Working />}
      </Section>}
    </>
  );
}
