import { useEffect, useState } from "react";
import { useShallow } from "zustand/react/shallow";
import { A } from "../assumptions";
import { AnnualTaxRateChart, TradOverfundingChart } from "../components/charts";
import { Field, Figures, InfoTip, NumberInput, PageHead, Section, Working, fmtMoney, fmtPct, useView } from "../components/ui";
import { rmdStartAge } from "../math";
import { ladderSavingsKey, taxRegimeKey, useStore } from "../store";
import type { Scenario } from "../types";

const VIEWS = [
  { id: "overview" as const, label: "Overview" },
  { id: "required" as const, label: "Required Withdrawals" },
  { id: "law" as const, label: "If The Law Changes" },
];

export default function Taxes() {
  const scenario = useStore((s) => s.scenario);
  return scenario && <TaxesOf scenario={scenario} />;
}

function TaxesOf({ scenario }: { scenario: Scenario }) {
  const view = useView("taxes", VIEWS);
  return (
    <div className="stack">
      <PageHead title="Taxes" views={VIEWS} view={view} />
      {view === "overview" && <TaxOverview scenario={scenario} />}
      {view === "required" && <Required scenario={scenario} />}
      {view === "law" && <LawChange scenario={scenario} />}
    </div>
  );
}

function TaxOverview({ scenario: s }: { scenario: Scenario }) {
  const { result, axisMode, raw, computed, run } = useStore(useShallow((st) => ({
    result: st.result, axisMode: st.axisMode, raw: st.laddersavings, computed: st.laddersavingsComputedKey, run: st.runLadderSavings,
  })));
  const converts = s.conversion_rule.kind !== "none";
  const wanted = ladderSavingsKey(s);
  useEffect(() => { if (converts && result && computed !== wanted) void run(); }, [converts, result, computed, wanted, run]);
  const saved = computed === wanted ? raw : null;
  if (!result) return <Working />;
  return (
    <>
      <Figures items={[
        { label: "Tax Over Your Life", value: fmtMoney(result.lifetime_tax.median_real), sub: `${fmtPct(result.lifetime_tax.as_pct_of_spending, 0)} of what you spend`, info: A.lifetimeTax },
        { label: "Share Of Income", value: fmtPct(result.lifetime_tax.effective_rate), info: A.effLifetimeTax },
        ...(converts ? [{ label: "Saved By Roth Conversions", value: saved ? fmtMoney(saved.saved_real) : "…",
          sub: saved ? `${fmtMoney(saved.without_ladder_real)} without them` : undefined, info: A.ladderSavings }] : []),
      ]} />
      <Section title="Tax Rate Each Year" info={A.marginalCurve}>
        <AnnualTaxRateChart result={result} axisMode={axisMode} retirementAge={s.retirement_age}
          claimingAge={s.social_security.claiming_age} birthYear={s.profile.birth_year} />
      </Section>
    </>
  );
}

function Required({ scenario: s }: { scenario: Scenario }) {
  const result = useStore((st) => st.result);
  const axisMode = useStore((st) => st.axisMode);
  const setTab = useStore((st) => st.setTab);
  const from = rmdStartAge(s.profile.birth_year);
  if (!result) return <Working />;
  const rows = result.rmd_schedule ?? [];
  if (!rows.length) {
    return <Section title="No Required Withdrawals">
      <p className="hint">The IRS makes you withdraw from traditional accounts from {from}. In this plan there is nothing left in them by then, or the plan ends first.</p>
    </Section>;
  }
  const first = rows[0];
  const spending = result.expenses_median_real[first.age - (s.sim.start_year - s.profile.birth_year)] ?? 0;
  const extra = Math.max(first.amount_real - spending, 0);
  return (
    <>
      <Figures items={[
        { label: `First One, At ${first.age}`, value: fmtMoney(first.amount_real), info: `From ${from} the IRS makes you withdraw part of your traditional accounts each year and pay income tax on it.` },
        { label: "Your Spending Then", value: fmtMoney(spending) },
        { label: "More Than You Need", value: fmtMoney(extra), sub: extra > 0 ? <>Taxed anyway. <button type="button" className="link-action"
          onClick={() => setTab("accounts", "conversions")}>Convert more, earlier</button></> : "all of it gets spent" },
      ]} />
      <Section title="Required Against Spending" info={A.tradOverfunding}>
        <TradOverfundingChart result={result} axisMode={axisMode} birthYear={s.profile.birth_year} />
      </Section>
      <Section title="Year By Year">
        <div className="table-scroll"><table className="table fit is-figures">
          <thead><tr><th>Age</th><th>Withdrawal</th><th>Next Dollar Taxed At<InfoTip text="Federal and state together." /></th><th>Traditional Left</th></tr></thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.year}><td>{r.age}</td><td>{fmtMoney(r.amount_real)}</td><td>{fmtPct(r.marginal_rate, 0)}</td><td>{fmtMoney(r.trad_remaining_real)}</td></tr>
            ))}
          </tbody>
        </table></div>
      </Section>
    </>
  );
}

function LawChange({ scenario: s }: { scenario: Scenario }) {
  const { result, raw, computed, run } = useStore(useShallow((st) => ({
    result: st.result, raw: st.taxregime, computed: st.taxregimeComputedKey, run: st.runTaxRegime,
  })));
  const now = s.sim.start_year - s.profile.birth_year;
  const [age, setAge] = useState(Math.max(s.retirement_age, now));
  const wanted = taxRegimeKey(s, age);
  useEffect(() => { if (result && computed !== wanted) void run(age); }, [result, computed, wanted, run, age]);
  const stress = computed === wanted ? raw : null;
  return (
    <Section title="If Taxes Went Up" info={A.taxRegime}>
      <div className="fields">
        <Field label="From Age" info="From then on, tax rates are 15% higher and the standard deduction is roughly halved.">
          <NumberInput className="is-age" lazy value={age} step={1} min={now} max={s.profile.horizon_age} onChange={(v) => setAge(Math.round(v))} />
        </Field>
      </div>
      {stress ? <Figures items={[
        { label: "Success Today", value: fmtPct(stress.base_success) },
        { label: "With Higher Taxes", value: fmtPct(stress.stressed_success), sub: `${stress.delta >= 0 ? "+" : ""}${fmtPct(stress.delta)} change` },
        { label: "More Tax Over Your Life", value: fmtMoney(stress.stressed_lifetime_tax_real - stress.base_lifetime_tax_real),
          sub: `on top of ${fmtMoney(stress.base_lifetime_tax_real)}` },
      ]} /> : <Working />}
    </Section>
  );
}
