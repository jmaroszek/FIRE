import { A } from "../../assumptions";
import { Axis, Bar, Row, Timeline } from "../../components/Timeline";
import { Choice, Field, Figures, NumberInput, PercentInput, Section, Switch, fmtAbout, fmtMoney, fmtPct } from "../../components/ui";
import { useDraft } from "../../components/useDraft";
import { amortize, yearsToRepay } from "../../housing";
import { ACCOUNT_LABELS } from "../../labels";
import { useStore } from "../../store";
import { lifeOf, phasesOf } from "../../timeline";
import type { AccountType, HousingConfig, Scenario } from "../../types";
import { loanTerms } from "./terms";

const LIQUID: AccountType[] = ["taxable", "cash"];

export default function Home({ scenario, h: saved }: { scenario: Scenario; h: HousingConfig }) {
  const result = useStore((st) => st.result);
  const axisMode = useStore((st) => st.axisMode);
  const setScenario = useStore((st) => st.setScenario);
  const { plan: s, preview, commit } = useDraft(scenario);
  const h = s.housing ?? saved;
  const up = (patch: Partial<HousingConfig>) => setScenario({ ...s, housing: { ...h, ...patch } });
  const life = lifeOf(s);
  const owned = h.owned === true;
  const owe = h.owned_balance ?? 0;
  const loan = amortize(loanTerms(h));
  const start = owned ? life.now : h.purchase_age;
  const paidOff = start + (owned ? yearsToRepay(owe, h.mortgage_rate, h.owned_payment ?? 0) : loan.payoffYear);
  const hasLoan = owned ? owe > 0 : loan.loan > 0;
  const yearly = h.home_price * (h.property_tax_rate + h.maintenance_pct) + h.insurance_annual;
  // the home series start one year before the first projected year
  const equity = result?.home_equity_real?.[s.retirement_age - life.now + 1];
  const scale = { ...life, phases: phasesOf(s), label: (age: number) => String(axisMode === "age" ? age : s.profile.birth_year + age) };
  const drag = (edge: "start" | "end", age: number) => preview({ ...s, housing: { ...h, ...(edge === "start"
    ? { purchase_age: Math.min(Math.max(age, life.now), (h.sale_age ?? life.horizon) - 1) }
    : { sale_age: age >= life.horizon ? null : Math.max(age + 1, start + 1) }) } });

  return (
    <>
      <Figures items={[
        ...(owned ? [
          { label: "Equity Today", value: fmtMoney(h.home_price - owe), sub: owe > 0 ? `${fmtMoney(owe)} still owed` : "no mortgage" },
        ] : [
          { label: "Monthly Payment", value: fmtMoney(loan.monthly), sub: `${fmtMoney(loan.loan)} at ${fmtPct(h.mortgage_rate)}` },
          { label: "Interest In All", value: fmtMoney(loan.totalInterest), sub: `over ${h.loan_term_years} years` },
        ]),
        { label: "Upkeep, Tax, Insurance", value: fmtMoney(yearly), sub: "a year" },
        ...(life.retire > life.now ? [{ label: "Equity At Retirement", value: equity != null ? fmtAbout(equity) : "…", info: A.housingEquity }] : []),
      ]} />
      <Timeline scale={scale} className="is-short">
        <Row name={null} className="tl-axis"><Axis /></Row>
        <Row name={<span className="tl-quiet">You Own It</span>}>
          <Bar start={start} end={(h.sale_age ?? life.horizon + 1) - 1} color="var(--series-1)" title="You own the home"
            label={h.sale_age != null ? `Sold at ${scale.label(h.sale_age)}` : undefined}
            onDrag={(edge, age) => { if (edge === "end" || !owned) drag(edge, age); }} onDone={commit} />
        </Row>
        {hasLoan && <Row name={<span className="tl-quiet">Mortgage</span>}>
          <Bar start={start} end={Math.min(paidOff, h.sale_age ?? Infinity, life.horizon + 1) - 1} color="var(--series-2)"
            title="Mortgage payments" />
        </Row>}
      </Timeline>
      <div className="columns">
        <Section title="The Home" info={A.housing}
          actions={<Choice label="Whether you own it" value={owned ? "owned" : "buy"}
            options={[{ value: "buy", label: "Plan To Buy" }, { value: "owned", label: "Own It" }]}
            onChange={(v) => up(v === "owned"
              // today's loan is unknown, so start from what the purchase settings imply
              ? { owned: true, purchase_age: life.now, owned_balance: owe || Math.round(loan.loan), owned_payment: h.owned_payment || Math.round(loan.monthly * 12) }
              : { owned: false, purchase_age: Math.max(h.purchase_age, life.now) })} />}>
          <div className="fields">
            <Field label={owned ? "Value Today" : "Price"} info={owned ? undefined : A.housingValue}>
              <NumberInput money value={h.home_price} step={10000} min={0} onChange={(v) => up({ home_price: v })} />
            </Field>
            {!owned && <>
              <Field label="Buy At Age">
                <NumberInput className="is-age" lazy value={h.purchase_age} step={1} min={life.now} max={life.horizon} onChange={(v) => up({ purchase_age: Math.round(v) })} />
              </Field>
              <Field label="Down Payment" info="Under 20% adds mortgage insurance.">
                <PercentInput value={h.down_payment_pct} step={1} min={0} max={100} onChange={(v) => up({ down_payment_pct: v })} />
              </Field>
              <Field label="Closing Costs" info="Title, fees and escrow, as a share of the price.">
                <PercentInput value={h.closing_costs_pct} step={0.5} min={0} onChange={(v) => up({ closing_costs_pct: v })} />
              </Field>
              <Field label="Paid From" info="Selling brokerage holdings may cause tax. Withdrawal Order uses whichever account comes next.">
                <select value={h.down_payment_account ?? ""} onChange={(e) => up({ down_payment_account: (e.target.value || null) as AccountType | null })}>
                  <option value="">Withdrawal Order</option>
                  {LIQUID.map((a) => <option key={a} value={a}>{ACCOUNT_LABELS[a]}</option>)}
                </select>
              </Field>
            </>}
            <Field label="Growth Above Inflation" info={A.housingAppreciation}>
              <PercentInput value={h.appreciation_real} step={0.25} onChange={(v) => up({ appreciation_real: v })} />
            </Field>
          </div>
        </Section>
        <Section title="The Mortgage">
          <div className="fields">
            {owned ? <>
              <Field label="Still Owed" info="From your last statement. Enter 0 if it is paid off.">
                <NumberInput money value={owe} step={5000} min={0} onChange={(v) => up({ owned_balance: v })} />
              </Field>
              {owe > 0 && <>
                <Field label="Rate"><PercentInput value={h.mortgage_rate} step={0.125} min={0} onChange={(v) => up({ mortgage_rate: v })} /></Field>
                <Field label="Paid A Year" info="Principal and interest only.">
                  <NumberInput money value={h.owned_payment ?? 0} step={500} min={0} onChange={(v) => up({ owned_payment: v })} />
                </Field>
                <Field label="Paid Off"><output className="readout">{Number.isFinite(paidOff) ? `Age ${paidOff}` : "Never"}</output></Field>
              </>}
            </> : <>
              <Field label={h.loan_type === "arm" ? "First Rate" : "Rate"}>
                <PercentInput value={h.mortgage_rate} step={0.125} min={0} onChange={(v) => up({ mortgage_rate: v })} />
              </Field>
              <Field label="Length">
                <NumberInput lazy value={h.loan_term_years} step={5} min={1} max={50} suffix="years" onChange={(v) => up({ loan_term_years: Math.round(v) })} />
              </Field>
              <Field label="Type" info="An adjustable loan keeps its first rate for a while, then changes once to the later rate.">
                <select value={h.loan_type} onChange={(e) => up({ loan_type: e.target.value as "fixed" | "arm" })}>
                  <option value="fixed">Fixed Rate</option>
                  <option value="arm">Adjustable</option>
                </select>
              </Field>
              {h.loan_type === "arm" && <>
                <Field label="First Rate Lasts">
                  <NumberInput lazy value={h.arm_fixed_years} step={1} min={1} max={h.loan_term_years} suffix="years" onChange={(v) => up({ arm_fixed_years: Math.round(v) })} />
                </Field>
                <Field label="Later Rate"><PercentInput value={h.arm_reset_rate} step={0.125} min={0} onChange={(v) => up({ arm_reset_rate: v })} /></Field>
              </>}
              <Field label="Points" info="Each point costs 1% of the loan up front for a lower rate.">
                <NumberInput className="is-age" value={h.points} step={0.25} min={0} onChange={(v) => up({ points: v })} />
              </Field>
              {h.down_payment_pct < 0.2 && <Field label="Mortgage Insurance" info={A.housingPmi}>
                <PercentInput value={h.pmi_rate} step={0.05} min={0} onChange={(v) => up({ pmi_rate: v })} />
              </Field>}
            </>}
            <Switch label="Deduct Interest When It Helps" info={A.housingItemize} checked={h.itemize_deductions}
              onChange={(v) => up({ itemize_deductions: v })} />
          </div>
        </Section>
        <Section title="Yearly Costs">
          <div className="fields">
            <Field label="Property Tax" info={A.housingPropertyTax}>
              <PercentInput value={h.property_tax_rate} step={0.1} min={0} onChange={(v) => up({ property_tax_rate: v })} />
            </Field>
            <Field label="Repairs" info="A share of the home's value. 1% is a common estimate.">
              <PercentInput value={h.maintenance_pct} step={0.25} min={0} onChange={(v) => up({ maintenance_pct: v })} />
            </Field>
            <Field label="Insurance">
              <NumberInput money value={h.insurance_annual} step={100} min={0} onChange={(v) => up({ insurance_annual: v })} />
            </Field>
          </div>
          {owned && yearly === 0 && (
            <p className="note">These are 0 because the setup counted them in your living costs. Fill them in only if you take them out there.</p>
          )}
        </Section>
        <Section title="Selling" info={A.housingSale}>
          <div className="fields">
            <Switch label="Sell It One Day" checked={h.sale_age != null}
              onChange={(v) => up({ sale_age: v ? Math.min(Math.max(75, start + 1), life.horizon) : null })} />
            {h.sale_age != null && <>
              <Field label="At Age">
                <NumberInput className="is-age" lazy value={h.sale_age} step={1} min={start + 1} max={life.horizon} onChange={(v) => up({ sale_age: Math.round(v) })} />
              </Field>
              <Field label="Selling Costs" info="Agents and closing, as a share of the price.">
                <PercentInput value={h.selling_costs_pct} step={0.5} min={0} onChange={(v) => up({ selling_costs_pct: v })} />
              </Field>
              <Field label="Proceeds Go To">
                <select value={h.sale_proceeds_account} onChange={(e) => up({ sale_proceeds_account: e.target.value as AccountType })}>
                  {LIQUID.map((a) => <option key={a} value={a}>{ACCOUNT_LABELS[a]}</option>)}
                </select>
              </Field>
              {owned && <Field label="What You Paid For It" info="Used for the tax on the gain. Leave it at 0 to count the gain from today's value.">
                <NumberInput money value={h.owned_purchase_price ?? 0} step={10000} min={0} onChange={(v) => up({ owned_purchase_price: v > 0 ? v : null })} />
              </Field>}
              <Field label="Tax-Free Gain" info="$250,000 for one person. It doubles in years you file jointly.">
                <NumberInput money value={h.cap_gains_exclusion} step={50000} min={0} onChange={(v) => up({ cap_gains_exclusion: v })} />
              </Field>
              <Field label="Tax Above That">
                <PercentInput value={h.cap_gains_rate} step={1} min={0} onChange={(v) => up({ cap_gains_rate: v })} />
              </Field>
            </>}
          </div>
        </Section>
      </div>
    </>
  );
}
