import { A } from "../../assumptions";
import { BestChoice } from "../../components/BestChoice";
import { Field, Figures, InfoTip, NumberInput, Section, Switch, Working, fmtAbout, fmtMoney, fmtPct } from "../../components/ui";
import { PENALTY_FREE_AGE } from "../../constants";
import { useStore } from "../../store";
import type { Scenario } from "../../types";
import { BRACKETS } from "./Withdrawals";

type Kind = "none" | "fill_bracket" | "custom" | "fixed";

export default function Conversions({ scenario: s }: { scenario: Scenario }) {
  const result = useStore((st) => st.result);
  const setScenario = useStore((st) => st.setScenario);
  const setTab = useStore((st) => st.setTab);
  const rule = s.conversion_rule;
  const set = (patch: Partial<Scenario["conversion_rule"]>) => setScenario({ ...s, conversion_rule: { ...rule, ...patch } });
  const now = s.sim.start_year - s.profile.birth_year;
  const kind: Kind = rule.kind === "fill_bracket" && rule.bracket_top === "custom" ? "custom" : rule.kind;
  const setKind = (to: Kind) => set(to === "custom" ? { kind: "fill_bracket", bracket_top: "custom" }
    : to === "fill_bracket" ? { kind: to, bracket_top: rule.bracket_top === "custom" ? "12" : rule.bracket_top } : { kind: to });
  const from = rule.start_age ?? Math.max(s.retirement_age, now);
  const until = rule.end_age ?? 72;
  const rows = result?.ladder_schedule ?? [];
  const rmd = result?.rmd_schedule[0];
  return (
    <>
      <Section title="Move Traditional Money To Roth" info={A.ladder}>
        <div className="fields">
          <Field label="Each Year">
            <select value={kind} onChange={(e) => setKind(e.target.value as Kind)}>
              <option value="none">Convert Nothing</option>
              <option value="fill_bracket">Fill A Tax Bracket</option>
              <option value="custom">Fill To An Income</option>
              <option value="fixed">Convert A Set Amount</option>
            </select>
          </Field>
          {kind === "fill_bracket" && <Field label="Fill Up To">
            <select value={rule.bracket_top} onChange={(e) => set({ bracket_top: e.target.value as typeof rule.bracket_top })}>
              {BRACKETS.map((b) => <option key={b.value} value={b.value}>{b.label}</option>)}
            </select>
          </Field>}
          {kind === "custom" && <Field label="Taxable Income" info="Converts until your taxable income reaches this, after required withdrawals, Social Security and other traditional withdrawals.">
            <NumberInput money value={rule.custom_top ?? 0} step={1000} min={0} onChange={(v) => set({ custom_top: v })} />
          </Field>}
          {kind === "fixed" && <Field label="Amount" info="The same every year whatever your other income, so watch the tax on the next dollar below.">
            <NumberInput money value={rule.annual_amount ?? 0} step={1000} min={0} onChange={(v) => set({ annual_amount: v })} />
          </Field>}
          {kind !== "none" && <>
            <Field label="From Age" info="Normally from retirement until 72. Before 59½, each conversion can be spent without a penalty after five years.">
              <NumberInput className="is-age" lazy value={from} step={1} min={now} max={until} onChange={(v) => set({ start_age: Math.round(v) })} />
            </Field>
            <Field label="Through Age">
              <NumberInput className="is-age" lazy value={until} step={1} min={from} max={s.profile.horizon_age} onChange={(v) => set({ end_age: Math.round(v) })} />
            </Field>
          </>}
          {kind !== "none" && s.aca.enabled && <Switch label="Protect My Health Subsidy" checked={rule.protect_aca_subsidy ?? false}
            onChange={(v) => set({ protect_aca_subsidy: v })}
            info="Before Medicare, converts less in years when more would push your income past the limit where the insurance subsidy ends." />}
        </div>
      </Section>
      <BestChoice scenario={s} question="converting" />
      {!result ? <Working /> : rows.length > 0 ? (
      <Section title="Year By Year" info="The middle outcome, in today's dollars.">
          <Figures items={[
            { label: "Converted In All", value: fmtAbout(rows.reduce((a, r) => a + r.amount_real, 0)) },
            { label: "Tax Paid To Convert", value: fmtAbout(rows.reduce((a, r) => a + r.conversion_tax_real, 0)) },
            ...(rmd ? [{ label: `First Required Withdrawal, At ${rmd.age}`, value: fmtAbout(rmd.amount_real),
              sub: <button type="button" className="link-action" onClick={() => setTab("taxes", "required")}>See them all</button> }] : []),
          ]} />
          <div className="table-scroll"><table className="table is-figures">
            <thead><tr>
              <th>Age</th><th>Converted</th>
              <th>Tax<InfoTip text="The extra income tax this conversion causes. It is paid from cash and brokerage money, not out of the conversion." /></th>
              <th>Free To Spend From</th>
              <th>Reachable After<InfoTip text="Everything you could still spend without a penalty at the end of that year." /></th>
              <th>Traditional Left</th>
              <th>Average Tax Rate</th>
              <th>Next Dollar Taxed At</th>
            </tr></thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.year}>
                  <td>{r.age}</td><td>{fmtMoney(r.amount_real)}</td><td>{fmtMoney(r.conversion_tax_real)}</td>
                  <td>{r.age >= PENALTY_FREE_AGE ? "At once" : `Age ${Math.min(r.matures - s.profile.birth_year, PENALTY_FREE_AGE)}`}</td>
                  <td className={r.accessible_left_real < 0 ? "error" : undefined}>{fmtMoney(r.accessible_left_real)}</td>
                  <td>{fmtMoney(r.trad_remaining_real)}</td><td>{fmtPct(r.effective_rate, 0)}</td><td>{fmtPct(r.marginal_rate, 0)}</td>
                </tr>
              ))}
            </tbody>
          </table></div>
        </Section>
      ) : kind !== "none" && <p className="hint">Nothing is converted in the typical outcome. There may be no traditional money, or no room under the limit.</p>}
    </>
  );
}
