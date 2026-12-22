import { retireAt } from "../../timeline";
import { useShallow } from "zustand/react/shallow";
import { A } from "../../assumptions";
import { SweepGainChart } from "../../components/charts";
import { Figures, ProgressBar, Section, Working, fmtAbout, fmtMoney, fmtPct } from "../../components/ui";
import { useFresh } from "../../components/useFresh";
import { PENALTY_FREE_AGE } from "../../constants";
import { isRetired } from "../../stage";
import { freedomKey, maxSpendKey, surfaceKey, sweepKey, useStore } from "../../store";
import type { Scenario } from "../../types";
import { affordableSpending, verdictAdvice, verdictTone } from "../../verdict";

export default function Verdict({ scenario: s }: { scenario: Scenario }) {
  const st = useStore(useShallow((x) => ({
    result: x.result, axisMode: x.axisMode, setScenario: x.setScenario,
    sweep: x.sweep, sweepKey: x.sweepComputedKey, runSweep: x.runSweep,
    surface: x.surface, surfaceKey: x.surfaceComputedKey, runSurface: x.runSurface,
    maxspend: x.maxspend, maxspendKey: x.maxspendComputedKey, runMaxSpend: x.runMaxSpend,
    freedom: x.freedom, freedomKey: x.freedomComputedKey, runFreedom: x.runFreedom,
  })));
  const { result } = st;
  const retired = isRetired(s);
  const now = s.sim.start_year - s.profile.birth_year;
  // someone already retired has no retirement age to choose, only what to spend
  const sweep = useFresh(retired ? null : sweepKey(s), st.sweepKey, st.sweep, st.runSweep);
  const surface = useFresh(retired ? null : surfaceKey(s), st.surfaceKey, st.surface, st.runSurface);
  const maxspend = useFresh(retired ? maxSpendKey(s) : null, st.maxspendKey, st.maxspend, st.runMaxSpend);
  const freedom = useFresh(freedomKey(s), st.freedomKey, st.freedom, st.runFreedom);
  const target = s.sim.success_threshold;
  const earliest = sweep?.years_to_fi != null ? now + sweep.years_to_fi : null;
  const setAge = (retirement_age: number) => st.setScenario(retireAt(s, retirement_age));
  const advice = result && verdictAdvice({
    rate: result.success_ci.rate, threshold: target, retirementAge: s.retirement_age, earliestAge: sweep ? earliest : undefined,
    spending: retired ? maxspend && { scale: maxspend.retirement_max_scale, capped: maxspend.retirement_capped }
      : surface ? affordableSpending(surface, s.retirement_age) : undefined,
  });
  const waiting = retired ? !maxspend : !sweep || !surface;
  const coast = freedom?.coast;

  return (
    <>
      {result ? (
        <div className={`verdict tone-${verdictTone(result.success_ci.rate, target)}`} role="status">
          <p className="verdict-line">
            {retired ? "Your" : `Retiring at ${s.retirement_age}, your`} plan works in{" "}
            <strong>{fmtPct(result.success_ci.rate)}</strong> of simulated futures.{" "}
            {result.success_ci.rate >= target ? `That meets your ${fmtPct(target, 0)} target.` : `Your target is ${fmtPct(target, 0)}.`}
          </p>
          <p className="verdict-advice">{advice ?? (waiting ? "Working out what would change that…" : "")}</p>
        </div>
      ) : <Working />}
      {!retired && (
        <Section title="Success At Each Retirement Age" info={A.sweep}
          actions={sweep && (earliest == null ? <span className="detail-word">No age up to 70 meets your target</span>
            : earliest === s.retirement_age ? <span className="detail-word">You plan the earliest age that works</span>
            : <button type="button" onClick={() => setAge(earliest)}>Plan For {earliest}, The Earliest That Works</button>)}>
          {sweep ? <SweepGainChart sweep={sweep} axisMode={st.axisMode} birthYear={s.profile.birth_year} /> : <Working />}
          <label className="age-slider">
            <span>Retire At <strong>{s.retirement_age}</strong></span>
            <input type="range" min={now + 1} max={70} value={s.retirement_age} onChange={(e) => setAge(Number(e.target.value))} />
          </label>
        </Section>
      )}
      <div className="columns is-tight">
        <Section title="Your FIRE Number" info={A.fireMc}>
          {freedom ? <>
            <Figures items={[
              { label: "25 Times Your Spending", value: fmtAbout(freedom.fire_number_simple), sub: `${fmtMoney(freedom.annual_retirement_expenses)} a year`, info: A.fireSimple },
              { label: retired ? "From Your Simulation" : "To Stop Work Today", value: freedom.fire_number_mc == null ? "Out of reach" : fmtAbout(freedom.fire_number_mc),
                sub: `for ${fmtPct(freedom.success_threshold, 0)} success, with your mix of accounts`,
                info: !retired && now < PENALTY_FREE_AGE ? "This can be far above 25 times your spending when much of your savings cannot be used before 59½ without a penalty." : undefined },
            ]} />
            <ProgressBar fraction={freedom.fire_progress_mc ?? freedom.fire_progress_simple ?? 0} />
          </> : <Working />}
        </Section>
        {!retired && <Section title={`Coasting To ${s.sim.coast_target_age}`} info={A.coast}>
          {freedom && coast ? <>
            <Figures items={[
              { label: "Saved Now", value: fmtMoney(freedom.current_total) },
              { label: "Enough To Stop Saving", value: coast.coast_number != null ? fmtAbout(coast.coast_number) : "–",
                sub: `growing ${fmtPct(coast.assumed_real_return)} a year after inflation` },
            ]} />
            <ProgressBar fraction={coast.progress ?? 0} />
          </> : <Working />}
        </Section>}
        {result && <Section title="How Sure Is This?" info={A.successRate}>
          <Figures items={[
            { label: "Likely Range", value: `${fmtPct(result.success_ci.lo)} – ${fmtPct(result.success_ci.hi)}`, sub: `from ${result.success_ci.n_paths.toLocaleString()} futures`, info: A.successCi },
            ...(result.longevity ? [{ label: "Money Outlasts You", value: fmtPct(result.longevity.money_outlasts_you),
              sub: `${fmtPct(result.longevity.alive_at_horizon, 0)} chance of reaching ${s.profile.horizon_age}`, info: A.longevity }] : []),
          ]} />
        </Section>}
      </div>
    </>
  );
}
