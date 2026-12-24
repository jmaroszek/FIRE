import "../styles/taxes.css";
import { useMemo, useRef, useState } from "react";
import { useShallow } from "zustand/react/shallow";
import { taxRegimeKey } from "../analyses";
import { A } from "../assumptions";
import { HigherTaxChart, RequiredChart, TaxByYearChart, TaxRateChart } from "../components/charts";
import { Choice, Collapsible, Figures, Group, InfoTip, NumberInput, PageHead, PercentInput, Row, Section, Working, fmtAbout, fmtMoney, fmtPct, useView } from "../components/ui";
import { useFresh } from "../components/useFresh";
import { fmtMove } from "../format";
import { rmdStartAge } from "../math";
import { ladderSavingsKey, useStore } from "../store";
import { sumOver, taxStages } from "../taxStages";
import type { Scenario, SimulateResult, TaxRegimeResult } from "../types";

const VIEWS = [
  { id: "overview" as const, label: "Overview" },
  { id: "required" as const, label: "Required withdrawals" },
  { id: "law" as const, label: "If taxes rise" },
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
        { label: "Tax over your life", value: fmtAbout(result.lifetime_tax.median_real),
          sub: `${fmtPct(result.lifetime_tax.effective_rate, 0)} of your income`, info: A.lifetimeTax },
        ...(retired !== null ? [{ label: "A year in retirement", value: fmtAbout(retired),
          sub: working !== null ? `${fmtAbout(working)} while you work` : undefined, info: "The average over all of those years, in today's dollars." }] : []),
        !converts ? { label: "Roth conversions", value: "None",
          sub: <button type="button" className="link-action" onClick={() => setTab("accounts", "conversions")}>See if they would help</button> }
          : { label: saved && saved.saved_real < 0 ? "Added by Roth conversions" : "Saved by Roth conversions",
            value: saved ? fmtAbout(Math.abs(saved.saved_real)) : "…", info: A.ladderSavings,
            sub: <button type="button" className="link-action" onClick={() => setTab("accounts", "conversions")}>Change them</button> },
      ]} />
      <Section title={shown === "rates" ? "Tax rate each year" : "Tax each year"}
        info={{ tax: A.taxByYear, without: A.taxWithout, rates: A.marginalCurve }[shown]}
        actions={<Choice label="What the chart shows" value={shown} onChange={setChosen} options={[
          { value: "tax", label: "Your plan" },
          ...(converts ? [{ value: "without" as const, label: "Without conversions" }] : []),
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
    return <Section title="No required withdrawals">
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
        { label: `First withdrawal, at ${first.age}`, value: fmtAbout(first.amount_real), sub: `you spend ${fmtAbout(spendingAt(first.age))} that year` },
        over ? { label: "More than you spend", value: `From ${over.age}`,
          sub: `${fmtAbout(extra.reduce((a, b) => a + b, 0))} in all, taxed all the same` }
          : { label: "More than you spend", value: "Never", sub: "you use all of it" },
      ]} />
      <Section title="Required withdrawals and your spending" info={A.tradOverfunding}
        actions={over && <button type="button" onClick={() => setTab("accounts", "conversions")}>Change Roth conversions</button>}>
        <RequiredChart result={result} axisMode={axisMode} from={first.age} careFrom={s.ltc?.enabled ? s.ltc.onset_age : undefined} />
      </Section>
      <Collapsible title="Year by year">
        <div className="table-scroll"><table className="table is-figures">
          <thead><tr><th>Age</th><th>Withdrawal</th><th>You spend</th><th>Next dollar taxed at<InfoTip text="Federal and state together." /></th><th>Traditional left</th></tr></thead>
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
  // the last answer for this plan stays, dimmed, while the next one is worked out
  const last = useRef<{ plan: string; answer: TaxRegimeResult } | null>(null);
  if (fresh) last.current = { plan: s.name, answer: fresh };
  const stress = last.current?.plan === s.name ? last.current.answer : null;
  return (
    <>
      <div className="columns tax-rise">
        <Group>
          <Row label="Tax rates rise by" info={A.taxRegime} press>
            <PercentInput value={rise.rateRise} step={5} min={0} max={100} onChange={(rateRise) => setRise({ ...rise, rateRise })} />
          </Row>
          <Row label="From age" press>
            <NumberInput className="is-age" lazy value={rise.sunsetAge} step={1} min={now} max={s.profile.horizon_age}
              onChange={(v) => setRise({ ...rise, sunsetAge: Math.round(v) })} />
          </Row>
          <Row label="Halve the standard deduction" press>
            <input type="checkbox" checked={rise.halveDeduction} onChange={(e) => setRise({ ...rise, halveDeduction: e.target.checked })} />
          </Row>
        </Group>
        {stress && <div className={fresh ? undefined : "is-updating"}>
          <Figures items={[
            { label: "Success", value: fmtPct(stress.stressed_success),
              sub: `${fmtMove(stress.delta)}${Math.abs(stress.delta) < 0.0005 ? "" : `, from ${fmtPct(stress.base_success)}`}` },
            { label: "More tax over your life", value: fmtAbout(stress.stressed_lifetime_tax_real - stress.base_lifetime_tax_real),
              sub: `on top of ${fmtAbout(stress.base_lifetime_tax_real)}` },
          ]} />
        </div>}
      </div>
      {!stress ? <Working /> : (
        <Section title="Tax each year">
          <HigherTaxChart result={result} axisMode={axisMode} today={stress.base_by_year_real} higher={stress.stressed_by_year_real} />
        </Section>
      )}
    </>
  );
}
