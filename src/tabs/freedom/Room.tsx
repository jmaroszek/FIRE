import { useState } from "react";
import { useShallow } from "zustand/react/shallow";
import { A } from "../../assumptions";
import { FulfillmentChart, HistogramChart, discretionaryPlanSeries, enjoymentFactor } from "../../components/charts";
import { Field, Figures, NumberInput, PercentInput, Section, Working, fmtAbout, fmtMoney, fmtPct } from "../../components/ui";
import { useFresh } from "../../components/useFresh";
import { fmtChance, fmtShort } from "../../format";
import { niceStep, percentile } from "../../math";
import { isRetired } from "../../stage";
import { freedomKey, sweepKey, useStore } from "../../store";
import type { Scenario, SimulateResult, SweepResult } from "../../types";

export default function Room({ scenario: s, result }: { scenario: Scenario; result: SimulateResult }) {
  const st = useStore(useShallow((x) => ({
    axisMode: x.axisMode, sweep: x.sweep, sweepKey: x.sweepComputedKey, runSweep: x.runSweep,
    freedom: x.freedom, freedomKey: x.freedomComputedKey, runFreedom: x.runFreedom,
  })));
  const retired = isRetired(s);
  const sweep = useFresh(retired ? null : sweepKey(s), st.sweepKey, st.sweep, st.runSweep);
  const freedom = useFresh(freedomKey(s), st.freedomKey, st.freedom, st.runFreedom);
  const legacy = s.sim.legacy_target;
  const typical = result.fan.real.p50;
  const left = Math.max(0, (typical[typical.length - 1] ?? 0) - legacy);
  const yearly = freedom?.annual_retirement_expenses ?? 0;
  const years = yearly > 0 ? Math.round(left / yearly) : null;
  const ending = result.ending_balance.real;
  // the richest tenth of futures share one bar, or they would squeeze the rest together
  const top = Math.max(percentile(ending, 90), 1);
  const size = niceStep(top / 24);
  return (
    <>
      <p className="fr-headline">
        {left <= 0 ? "In a typical future you use everything you saved." : <>
          In a typical future, <strong>{fmtAbout(left)}</strong> is left at {s.profile.horizon_age}
          {legacy > 0 && `, beyond the ${fmtMoney(legacy)} you want to leave`}
          {years != null && years > 0 && `. That is ${years.toLocaleString()} more ${years === 1 ? "year" : "years"} of spending`}.
        </>}
      </p>
      {!retired && <Section title="What Another Year Of Work Buys" info={A.frontier}>
        {sweep ? <WorkYears sweep={sweep} scenario={s} yearly={yearly} offset={st.axisMode === "age" ? 0 : s.profile.birth_year} /> : <Working />}
      </Section>}
      <div className="columns">
        <Section title={`What Is Left At ${s.profile.horizon_age}`} info={A.endingBalance}>
          <HistogramChart values={ending} unit="money" uirevision="ending-real" title="" clampOverflow
            bins={{ start: Math.min(0, Math.floor(percentile(ending, 1) / size) * size), size, end: Math.ceil(top / size) * size }}
            markers={[{ value: percentile(ending, 50), label: `Middle ${fmtAbout(percentile(ending, 50))}` }]} xTitle="Net worth, in today's dollars" />
        </Section>
        <WhileActive scenario={s} result={result} />
      </div>
    </>
  );
}

/** The years around the planned one, side by side: how safe each is, and what goes unspent. */
function WorkYears({ sweep, scenario: s, yearly, offset }: { sweep: SweepResult; scenario: Scenario; yearly: number; offset: number }) {
  const tried = Object.keys(sweep.sweep).map(Number).sort((a, b) => a - b);
  const plan = s.retirement_age;
  const now = s.sim.start_year - s.profile.birth_year;
  const from = Math.max(Math.min(plan - 2, tried[tried.length - 1] - 6), now + 1);
  const ages = tried.filter((a) => a >= from && a < from + 7);
  const left = (age: number) => Math.max(sweep.estate_p50?.[String(age)] ?? 0, 0);
  const most = Math.max(...ages.map(left), 1);
  return (
    <div className="table-scroll">
      <table className="table fr-years">
        <thead><tr><th>Retire</th><th colSpan={2}>Success</th>
          {sweep.estate_p50 && <><th colSpan={2}>Left At {s.profile.horizon_age}</th><th className="is-number">Years Unspent</th></>}</tr></thead>
        <tbody>
          {ages.map((age) => {
            const rate = sweep.sweep[String(age)];
            return (
              <tr key={age} className={age === plan ? "is-plan" : undefined}>
                <td>{age + offset}{age === plan && <small>Your Plan</small>}</td>
                <td className="is-number">{fmtChance(rate)}</td>
                <td><span className={rate >= sweep.threshold ? "fr-meter is-full" : "fr-meter"} aria-hidden="true">
                  <i style={{ width: `${rate * 100}%` }} /><b style={{ left: `${sweep.threshold * 100}%` }} /></span></td>
                {sweep.estate_p50 && <>
                  <td className="is-number">{fmtShort(left(age))}</td>
                  <td><span className="fr-meter is-left" aria-hidden="true"><i style={{ width: `${(left(age) / most) * 100}%` }} /></span></td>
                  <td className="is-number">{yearly > 0 ? Math.round(left(age) / yearly).toLocaleString() : "–"}</td>
                </>}
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

/** How much of the spending you choose falls in the years you can enjoy it most. */
function WhileActive({ scenario: s, result }: { scenario: Scenario; result: SimulateResult }) {
  const axisMode = useStore((st) => st.axisMode);
  const now = s.sim.start_year - s.profile.birth_year;
  const [until, setUntil] = useState(Math.max(75, s.retirement_age, now));
  const [later, setLater] = useState(0.3);
  const chosen = discretionaryPlanSeries(s, result.ages).map((v, i) => v * (result.spending_mult_median?.[i] ?? 1));
  const total = chosen.reduce((a, b) => a + b, 0);
  const active = chosen.reduce((a, v, i) => a + (result.ages[i] <= until ? v : 0), 0);
  const enjoyed = chosen.map((v, i) => v * enjoymentFactor(result.ages[i], until, later));
  return (
    <Section title="Extras While You Can Enjoy Them" info={A.fulfillment}>
      {total <= 0 ? <p className="hint">Every cost in this plan is marked essential. Switch Essential off for travel, dining out and other extras on Cash Flow to use this.</p> : <>
        <div className="fields">
          <Field label="Active Until Age">
            <NumberInput className="is-age" lazy value={until} step={1} min={Math.max(s.retirement_age, now)} max={90} onChange={(v) => setUntil(Math.round(v))} />
          </Field>
          <Field label="A Dollar At 90 Is Worth" info="How much you enjoy a dollar at 90, against one in your active years.">
            <PercentInput value={later} step={5} min={0} max={100} onChange={setLater} />
          </Field>
        </div>
        <Figures items={[
          { label: `Spent By ${until}`, value: fmtPct(active / total, 0), sub: "of your extras" },
          { label: "Worth To You", value: `${Math.round((enjoyed.reduce((a, b) => a + b, 0) / total) * 100)}¢`, sub: "of each dollar" },
        ]} />
        <FulfillmentChart x={axisMode === "age" ? result.ages : result.years} planned={chosen} enjoyed={enjoyed} />
      </>}
    </Section>
  );
}
