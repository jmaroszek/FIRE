import { useState } from "react";
import { useShallow } from "zustand/react/shallow";
import { A } from "../../assumptions";
import { FrontierChart, FulfillmentChart, HistogramChart, discretionaryPlanSeries } from "../../components/charts";
import { Field, Figures, NumberInput, PercentInput, Section, Working, fmtAbout, fmtMoney, fmtPct } from "../../components/ui";
import { useFresh } from "../../components/useFresh";
import { niceStep, percentile } from "../../math";
import { isRetired } from "../../stage";
import { freedomKey, sweepKey, useStore } from "../../store";
import type { Scenario, SimulateResult } from "../../types";

export default function Room({ scenario: s, result }: { scenario: Scenario; result: SimulateResult }) {
  const st = useStore(useShallow((x) => ({
    axisMode: x.axisMode, sweep: x.sweep, sweepKey: x.sweepComputedKey, runSweep: x.runSweep,
    freedom: x.freedom, freedomKey: x.freedomComputedKey, runFreedom: x.runFreedom,
  })));
  const retired = isRetired(s);
  const sweep = useFresh(retired ? null : sweepKey(s), st.sweepKey, st.sweep, st.runSweep);
  const freedom = useFresh(freedomKey(s), st.freedomKey, st.freedom, st.runFreedom);
  const typical = result.fan.real.p50;
  const left = typical[typical.length - 1] ?? 0;
  // the balances begin one year before the first projected year
  const at = result.ages.findIndex((a) => a >= s.retirement_age);
  const start = at >= 0 ? typical[at + 1] ?? 0 : 0;
  const yearly = freedom?.annual_retirement_expenses ?? 0;
  const marker = retired ? null : st.axisMode === "age" ? s.retirement_age : s.profile.birth_year + s.retirement_age;
  const ending = result.ending_balance.real;
  const top = Math.max(percentile(ending, 99), 1);
  const size = niceStep(top / 35);
  return (
    <>
      <Figures items={[
        { label: "Left Over At The End", value: fmtAbout(Math.max(0, left - s.sim.legacy_target)), sub: s.sim.legacy_target > 0 ? `beyond the ${fmtMoney(s.sim.legacy_target)} you want to leave` : "in a typical future", info: A.estateAboveLegacy },
        ...(yearly > 0 ? [{ label: "That Would Pay For", value: `${Math.round(left / yearly)} years`, sub: "of spending you never did", info: A.estateYears }] : []),
        ...(start > 0 ? [{ label: "Growth In Retirement", value: `${(left / start).toFixed(1)}×`, sub: left > start ? "you spent less than it earned" : "you used it, as planned", info: A.growthMultiple }] : []),
      ]} />
      {!retired && <Section title="What Another Year Of Work Buys" info={A.frontier}>
        {sweep ? <FrontierChart sweep={sweep} axisMode={st.axisMode} birthYear={s.profile.birth_year} retirementMarker={marker}
          annualExpenses={freedom?.annual_retirement_expenses} /> : <Working />}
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

/** How much of the spending you choose falls in the years you can enjoy it most. */
function WhileActive({ scenario: s, result }: { scenario: Scenario; result: SimulateResult }) {
  const axisMode = useStore((st) => st.axisMode);
  const now = s.sim.start_year - s.profile.birth_year;
  const [until, setUntil] = useState(Math.max(75, s.retirement_age, now));
  const [later, setLater] = useState(0.3);
  const chosen = discretionaryPlanSeries(s, result.ages).map((v, i) => v * (result.spending_mult_median?.[i] ?? 1));
  const total = chosen.reduce((a, b) => a + b, 0);
  const active = chosen.reduce((a, v, i) => a + (result.ages[i] <= until ? v : 0), 0);
  return (
    <Section title="Spending While You Can Enjoy It" info={A.fulfillment}>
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
          { label: `Spent By ${until}`, value: fmtPct(active / total, 0), sub: "of what you spend on extras" },
          { label: "Spent Later", value: fmtPct(1 - active / total, 0) },
        ]} />
        <FulfillmentChart result={result} axisMode={axisMode} retirementAge={s.retirement_age} birthYear={s.profile.birth_year}
          goGoEnd={until} floor={later} discretionarySpend={chosen} />
      </>}
    </Section>
  );
}
