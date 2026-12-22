import { A } from "../../assumptions";
import { HealthcareCostChart } from "../../components/charts";
import { Field, Figures, NumberInput, Section, Switch, Working, fmtAbout } from "../../components/ui";
import { partnerDates } from "../../partner";
import { useStore } from "../../store";
import type { Scenario } from "../../types";

export default function Insurance({ scenario: s }: { scenario: Scenario }) {
  const result = useStore((st) => st.result);
  const axisMode = useStore((st) => st.axisMode);
  const setScenario = useStore((st) => st.setScenario);
  const { aca, irmaa, conversion_rule: rule } = s;
  const set = (patch: Partial<Scenario["aca"]>) => setScenario({ ...s, aca: { ...aca, ...patch } });
  const now = s.sim.start_year - s.profile.birth_year;
  const early = now < aca.coverage_end_age;
  // cover from a job lasts until the last of you stops working
  const partner = partnerDates(s);
  const partnerStops = partner && s.partner!.income.gross_salary > 0 ? partner.retires : null;
  const youStop = partnerStops != null && s.income.gross_salary <= 0 ? now : s.retirement_age;
  const jobsEnd = Math.min(Math.max(youStop, partnerStops ?? 0), aca.coverage_end_age);
  const from = Math.max(aca.coverage_start_age, jobsEnd);
  const cost = result?.healthcare?.net_cost_real ?? [];
  const subsidy = result?.healthcare?.subsidy_real ?? [];
  const sum = (v: number[]) => v.reduce((a, b) => a + b, 0);
  const peak = cost.length ? Math.max(...cost) : 0;
  const anything = [...cost, ...subsidy].some((v) => v > 1);
  const buying = early && aca.enabled;
  const modeled = irmaa.enabled || buying;

  return (
    <>
      <div className="columns">
        {early && (
          <Section title="Insurance Before Medicare" info={A.aca}
            actions={<Switch label="Buy My Own" checked={aca.enabled} onChange={(enabled) => set({ enabled })}
              info="Marketplace insurance from retirement until 65, with the subsidy your income allows. Do not also list this premium as a cost." />}>
            {aca.enabled ? <>
              <div className="fields">
                <Field label="Your Plan, A Year" info="What the plan you expect to buy costs before any subsidy. With a partner, the price for two.">
                  <NumberInput money value={aca.actual_annual} step={500} min={0} onChange={(v) => set({ actual_annual: v })} />
                </Field>
                <Field label="Benchmark, A Year" info="The second-cheapest Silver plan where you live, which sets the size of the subsidy. With a partner, the price for two.">
                  <NumberInput money value={aca.benchmark_annual} step={500} min={0} onChange={(v) => set({ benchmark_annual: v })} />
                </Field>
                <Field label="From Age" info="Later than retirement if you have cover from elsewhere until then.">
                  <NumberInput className="is-age" lazy value={from} step={1} min={jobsEnd} max={aca.coverage_end_age}
                    onChange={(v) => set({ coverage_start_age: Math.round(v) })} />
                </Field>
                <Field label="Until Age" info="Medicare starts at 65.">
                  <NumberInput className="is-age" lazy value={aca.coverage_end_age} step={1} min={from} max={s.profile.horizon_age}
                    onChange={(v) => set({ coverage_end_age: Math.round(v) })} />
                </Field>
                <Field label="Subsidy Rules" info="Today's law ends the subsidy at 400% of the poverty line. From 2021 to 2025 there was no such limit.">
                  <select value={aca.subsidy_rules ?? "current_law"} onChange={(e) => set({ subsidy_rules: e.target.value as "current_law" | "enhanced" })}>
                    <option value="current_law">Today's Law</option>
                    <option value="enhanced">2021 To 2025 Rules Return</option>
                  </select>
                </Field>
              </div>
              {(aca.subsidy_rules ?? "current_law") === "current_law" && rule.kind !== "none" && !rule.protect_aca_subsidy && (
                <p className="note">Your Roth conversions can push your income past the limit and lose the subsidy.{" "}
                  <button type="button" className="link-action" onClick={() =>
                    setScenario({ ...s, conversion_rule: { ...rule, protect_aca_subsidy: true } })}>Keep them under it</button></p>
              )}
            </> : <p className="hint">Off. Premiums before 65 are not counted, unless you list them yourself.</p>}
          </Section>
        )}
        <Section title="Medicare From 65" info={A.irmaa}>
          <Switch label="Add The Medicare Surcharge On High Incomes" checked={irmaa.enabled}
            onChange={(enabled) => setScenario({ ...s, irmaa: { ...irmaa, enabled } })} />
        </Section>
      </div>
      {modeled && (
        <Section title={buying ? "Insurance Cost Each Year" : "Medicare Surcharge Each Year"} info={A.healthcareTrajectory}>
          <Figures items={[
            { label: buying ? "Premiums In All" : "Surcharge In All", value: result ? fmtAbout(sum(cost)) : "…",
              sub: buying ? "after subsidies, in today's dollars" : "in today's dollars" },
            ...(buying ? [{ label: "Subsidies In All", value: result ? fmtAbout(sum(subsidy)) : "…" }] : []),
            ...(peak > 1 && result ? [{ label: "Most In One Year", value: fmtAbout(peak), sub: `at age ${result.ages[cost.indexOf(peak)]}` }] : []),
          ]} />
          {!result ? <Working /> : anything
            ? <HealthcareCostChart result={result} name={buying ? "Insurance After Subsidy" : "Medicare Surcharge"} axisMode={axisMode} retirementAge={s.retirement_age}
                coverageEndAge={aca.coverage_end_age} birthYear={s.profile.birth_year} />
            : <p className="hint">Your income stays below the surcharge, so there is nothing extra to pay.</p>}
        </Section>
      )}
    </>
  );
}
