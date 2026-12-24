import { useEffect, useRef, useState } from "react";
import { useShallow } from "zustand/react/shallow";
import { fmtRate } from "../format";
import { isRetired } from "../stage";
import { useStore } from "../store";
import { retireAt } from "../timeline";
import { verdictTone } from "../verdict";
import Icon from "./Icon";
import { NumberInput } from "./ui";

const MAX_RETIREMENT_AGE = 70;

/** The headline, on every tab: when you plan to retire, how likely the plan is to
 *  work, and how far your edits have moved it since the plan was opened or saved. */
export default function PlanStatus() {
  const { scenario, result, simulating, dirty, setScenario, setTab } = useStore(useShallow((s) => ({
    scenario: s.scenario, result: s.result, simulating: s.simulating, dirty: s.dirty,
    setScenario: s.setScenario, setTab: s.setTab,
  })));
  const [baseline, setBaseline] = useState<number | null>(null);
  // while a change is worked out, the last answer for this plan stays, dimmed
  const last = useRef<{ plan: string; rate: number } | null>(null);
  if (scenario && result) last.current = { plan: scenario.name, rate: result.success_ci.rate };
  const rate = last.current && last.current.plan === scenario?.name ? last.current.rate : null;
  useEffect(() => {
    if (!dirty && !simulating) setBaseline(rate);
  }, [dirty, simulating, rate]);

  if (!scenario) return null;
  const retired = isRetired(scenario);
  const age = scenario.retirement_age;
  const startAge = scenario.sim.start_year - scenario.profile.birth_year;
  const setAge = (v: number) => setScenario(retireAt(scenario, v));
  const points = dirty && rate != null && baseline != null ? (rate - baseline) * 100 : 0;
  const moved = Math.abs(points) >= 0.05;
  const tone = rate == null ? "" : `tone-${verdictTone(rate, scenario.sim.success_threshold)}`;

  return (
    <div className="plan-status">
      {retired ? <strong>Retired</strong> : <span className="plan-status-age">
        Retire at
        <button className="ghost" aria-label="Retire a year earlier" title="Retire a year earlier"
          disabled={age <= startAge + 1} onClick={() => setAge(age - 1)}><Icon name="dash" /></button>
        <NumberInput className="is-age" lazy value={age} step={1} min={startAge + 1} max={scenario.profile.horizon_age}
          label="Retirement age" onChange={(v) => setAge(Math.round(v))} />
        <button className="ghost" aria-label="Retire a year later" title="Retire a year later"
          disabled={age >= MAX_RETIREMENT_AGE} onClick={() => setAge(age + 1)}><Icon name="plus" /></button>
      </span>}
      <button className={`ghost plan-status-rate ${tone} ${simulating || !result ? "is-updating" : ""}`}
        title="The share of simulated futures in which this plan works. Open it for the details."
        onClick={() => setTab("freedom")}>
        <strong>{rate == null ? "…" : fmtRate(rate)}</strong> success
        {moved && !simulating && (
          <span className={`plan-status-delta ${points > 0 ? "up" : "down"}`}
            title="Change since you opened or last saved this plan">
            {points > 0 ? "+" : "−"}{Math.abs(points).toFixed(1)}
          </span>
        )}
      </button>
    </div>
  );
}
