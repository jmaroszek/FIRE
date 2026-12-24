import { useMemo, useState } from "react";
import { useShallow } from "zustand/react/shallow";
import { taxRegimeKey } from "../analyses";
import { A } from "../assumptions";
import { HigherTaxChart, RequiredChart, TaxByYearChart, TaxRateChart } from "../components/charts";
import { Choice, Collapsible, Field, Figures, InfoTip, NumberInput, PageHead, PercentInput, Section, Switch, Working, fmtAbout, fmtMoney, fmtPct, useView } from "../components/ui";
import { useFresh } from "../components/useFresh";
import { fmtMove } from "../format";
import { rmdStartAge } from "../math";
import { ladderSavingsKey, useStore } from "../store";
import { sumOver, taxStages } from "../taxStages";
import type { Scenario, SimulateResult } from "../types";

const VIEWS = [
  { id: "overview" as const, label: "Overview" },
  { id: "required" as const, label: "Required Withdrawals" },
  { id: "law" as const, label: "If Taxes Rise" },
];

export default function Taxes() {
  const scenario = useStore((s) => s.scenario);
  return scenario && <TaxesOf scenario={scenario} />;
}

function TaxesOf({ scenario }: { scenario: Scenario }) {
  const view = useView("taxes", VIEWS);
  const result = useStore((s) => s.result);
  return (
    <div className="stack">
      <PageHead title="Taxes" views={VIEWS} view={view} />
      {!result ? <Working />
        : view === "overview" ? <TaxOverview scenario={scenario} result={result} />
        : view === "required" ? <RequiredWithdrawals scenario={scenario} result={result} />
        : <HigherTaxes scenario={scenario} result={result} />}
    </div>
  );
}

type Shown = "tax" | "without" | "rates";

function TaxOverview({ scenario: s, result }: { scenario: Scenario; result: SimulateResult }) {
  const { axisMode, raw, computed, run, setTab } = useStore(useShallow((st) => ({
    axisMode: st.axisMode, raw: st.laddersavings, computed: st.laddersavingsComputedKey, run: st.runLadderSavings, setTab: st.setTab,
  })));
  const converts = s.conversion_rule.kind !== "none";
  const saved = useFresh(converts ? ladderSavingsKey(s) : null, computed, raw, run);
  const [chosen, setChosen] = useState<Shown>("tax");
  const shown = chosen === "without" && !converts ? "tax" : chosen;

  const { ages, taxes_median_real: tax } = result;
  const last = ages[ages.length - 1];
  const stages = useMemo(() => taxStages(result.ages, {
    retirement: s.retirement_age,
    claiming: result.ss_income_median_real.some((v) => v > 1) ? s.social_security.claiming_age : null,
    required: result.rmd_schedule[0]?.age ?? null,
  }), [result, s.retirement_age, s.social_security.claiming_age]);
  const retiredFrom = Math.max(s.retirement_age, ages[0]);
  const perYear = (from: number, to: number) => (to < from ? null : sumOver(ages, tax, from, to) / (to - from + 1));
  const working = perYear(ages[0], retiredFrom - 1);
  const retired = perYear(retiredFrom, last);

  return (
    <>
      <Figures items={[
        { label: "Tax Over Your Life", value: fmtAbout(result.lifetime_tax.median_real),
          sub: `${fmtPct(result.lifetime_tax.effective_rate, 0)} of your income`, info: A.lifetimeTax },
        ...(retired !== null ? [{ label: "A Year In Retirement", value: fmtAbout(retired),
          sub: working !== null ? `${fmtAbout(working)} while you work` : undefined, info: "The average over all of those years, in today's dollars." }] : []),
        !converts ? { label: "Roth Conversions", value: "None",
          sub: <button type="button" className="link-action" onClick={() => setTab("accounts", "conversions")}>See if they would help</button> }
          : { label: saved && saved.saved_real < 0 ? "Added By Roth Conversions" : "Saved By Roth Conversions",
            value: saved ? fmtAbout(Math.abs(saved.saved_real)) : "…", info: A.ladderSavings,
            sub: <button type="button" className="link-action" onClick={() => setTab("accounts", "conversions")}>Change them</button> },
      ]} />
      <Section title={shown === "rates" ? "Tax Rate Each Year" : "Tax Each Year"}
        info={{ tax: A.taxByYear, without: A.taxWithout, rates: A.marginalCurve }[shown]}
        actions={<Choice label="What the chart shows" value={shown} onChange={setChosen} options={[
          { value: "tax", label: "Your Plan" },
          ...(converts ? [{ value: "without" as const, label: "Without Conversions" }] : []),
          { value: "rates", label: "Rates" },
        ]} />}>
        {shown === "rates" ? <TaxRateChart result={result} axisMode={axisMode} stages={stages} />
          : <TaxByYearChart result={result} axisMode={axisMode} stages={stages}
            without={shown === "without" ? saved?.without_by_year_real : undefined} />}
      </Section>
    </>
  );
}

function RequiredWithdrawals({ scenario: s, result }: { scenario: Scenario; result: SimulateResult }) {
  const axisMode = useStore((st) => st.axisMode);
  const setTab = useStore((st) => st.setTab);
  const from = rmdStartAge(s.profile.birth_year);
  const rows = result.rmd_schedule;
  if (!rows.length) {
    return <Section title="No Required Withdrawals">
      <p className="hint">The IRS makes you withdraw from traditional accounts from {from}. In this plan there is nothing left in them by then, or the plan ends first.</p>
    </Section>;
  }
  const first = rows[0];
  const spendingAt = (age: number) => result.expenses_median_real[age - result.ages[0]] ?? 0;
  const extra = rows.map((r) => Math.max(0, r.amount_real - spendingAt(r.age)));
  const over = rows.find((_, i) => extra[i] > 0);
  return (
    <>
      <Figures items={[
        { label: `First Withdrawal, At ${first.age}`, value: fmtAbout(first.amount_real), sub: `you spend ${fmtAbout(spendingAt(first.age))} that year` },
        over ? { label: "More Than You Spend", value: `From ${over.age}`,
          sub: `${fmtAbout(extra.reduce((a, b) => a + b, 0))} in all, taxed all the same` }
          : { label: "More Than You Spend", value: "Never", sub: "you use all of it" },
      ]} />
      <Section title="Required Withdrawals And Your Spending" info={A.tradOverfunding}
        actions={over && <button type="button" onClick={() => setTab("accounts", "conversions")}>Change Roth Conversions</button>}>
        <RequiredChart result={result} axisMode={axisMode} from={first.age} careFrom={s.ltc?.enabled ? s.ltc.onset_age : undefined} />
      </Section>
      <Collapsible title="Year By Year">
        <div className="table-scroll"><table className="table is-figures">
          <thead><tr><th>Age</th><th>Withdrawal</th><th>You Spend</th><th>Next Dollar Taxed At<InfoTip text="Federal and state together." /></th><th>Traditional Left</th></tr></thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.year}><td>{r.age}</td><td>{fmtMoney(r.amount_real)}</td><td>{fmtMoney(spendingAt(r.age))}</td>
                <td>{fmtPct(r.marginal_rate, 0)}</td><td>{fmtMoney(r.trad_remaining_real)}</td></tr>
            ))}
          </tbody>
        </table></div>
      </Collapsible>
    </>
  );
}

function HigherTaxes({ scenario: s, result }: { scenario: Scenario; result: SimulateResult }) {
  const { axisMode, raw, computed, tried, run } = useStore(useShallow((st) => ({
    axisMode: st.axisMode, raw: st.taxregime, computed: st.taxregimeComputedKey, tried: st.taxregimeComputedParams, run: st.runTaxRegime,
  })));
  const now = s.sim.start_year - s.profile.birth_year;
  const [rise, setRise] = useState({
    rateRise: 0.15, halveDeduction: true, sunsetAge: Math.max(s.retirement_age, now), ...tried,
  });
  const fresh = useFresh(taxRegimeKey(s, rise), computed, raw, () => run(rise));
  const stress = fresh ?? raw; // the last answer stays, dimmed, while the next one is worked out
  return (
    <>
      <div className="fields">
        <Field label="Rates Rise By" info={A.taxRegime}>
          <PercentInput value={rise.rateRise} step={5} min={0} max={100} onChange={(rateRise) => setRise({ ...rise, rateRise })} />
        </Field>
        <Field label="From Age">
          <NumberInput className="is-age" lazy value={rise.sunsetAge} step={1} min={now} max={s.profile.horizon_age}
            onChange={(v) => setRise({ ...rise, sunsetAge: Math.round(v) })} />
        </Field>
        <Switch label="Halve The Standard Deduction" checked={rise.halveDeduction} onChange={(halveDeduction) => setRise({ ...rise, halveDeduction })} />
      </div>
      {!stress ? <Working /> : <>
        <div className={fresh ? undefined : "is-updating"}>
          <Figures items={[
            { label: "Success", value: fmtPct(stress.stressed_success), sub: `${fmtMove(stress.delta)}${Math.abs(stress.delta) < 0.0005 ? "" : `, from ${fmtPct(stress.base_success)}`}` },
            { label: "More Tax Over Your Life", value: fmtAbout(stress.stressed_lifetime_tax_real - stress.base_lifetime_tax_real),
              sub: `on top of ${fmtAbout(stress.base_lifetime_tax_real)}` },
          ]} />
        </div>
        <Section title="Tax Each Year">
          <HigherTaxChart result={result} axisMode={axisMode} today={stress.base_by_year_real} higher={stress.stressed_by_year_real} />
        </Section>
      </>}
    </>
  );
}
