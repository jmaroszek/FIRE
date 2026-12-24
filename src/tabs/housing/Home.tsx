import { A } from "../../assumptions";
import { InfoTip, NumberInput, PercentInput, Section, Switch, fmtAbout, fmtMoney } from "../../components/ui";
import { useDraft } from "../../components/useDraft";
import { fmtShort } from "../../format";
import { amortize, homePath, yearsToRepay } from "../../housing";
import { ACCOUNT_LABELS } from "../../labels";
import { useStore } from "../../store";
import { lifeOf } from "../../timeline";
import type { AccountType, HousingConfig, Scenario } from "../../types";
import AgeChart, { type Handle } from "./AgeChart";
import { More, Parts, SetRow } from "./parts";
import { loanTerms, monthlyCosts, paymentLater } from "./terms";
import { usePrices } from "./usePrices";

/** Each year averaged with the two on either side, as far as the ends allow. */
const smooth = (values: number[]) => values.map((_, i) => {
  const reach = Math.min(2, i, values.length - 1 - i);
  const near = values.slice(i - reach, i + reach + 1);
  return Math.exp(near.reduce((sum, v) => sum + Math.log(v), 0) / near.length);
});

const LIQUID: AccountType[] = ["taxable", "cash"];
const plain = (rate: number) => `${Math.round(rate * 10000) / 100}%`;

export default function Home({ scenario, h: saved }: { scenario: Scenario; h: HousingConfig }) {
  const axisMode = useStore((st) => st.axisMode);
  const setScenario = useStore((st) => st.setScenario);
  const prices = usePrices(scenario);
  const { plan: s, preview, commit } = useDraft(scenario);
  const h = s.housing ?? saved;
  const up = (patch: Partial<HousingConfig>) => setScenario({ ...s, housing: { ...h, ...patch } });
  const drag = (patch: Partial<HousingConfig>) => preview({ ...s, housing: { ...h, ...patch } });

  const life = lifeOf(s);
  const owned = h.owned === true;
  const label = (age: number) => String(axisMode === "age" ? age : s.profile.birth_year + age);
  const said = (age: number) => (axisMode === "age" ? `age ${age}` : label(age));
  const owe = h.owned_balance ?? 0;
  const loan = amortize(loanTerms(h));
  const start = owned ? life.now : h.purchase_age;
  const paidOff = start + (owned ? yearsToRepay(owe, h.mortgage_rate, h.owned_payment ?? 0) : loan.payoffYear);
  const outlives = paidOff < (h.sale_age ?? life.horizon);
  const cost = monthlyCosts(h);
  const later = paymentLater(h);
  const running = cost.total - cost.mortgage - cost.pmi;
  const down = h.home_price * h.down_payment_pct;
  const closing = h.home_price * h.closing_costs_pct;
  const points = (loan.loan * h.points) / 100;

  const path = homePath(h, life, s.inflation.mean, prices);
  const yours = path.worth.map((v, i) => (v == null ? null : v - path.owed[i]!));
  // drawn along the trend, without the small yearly wobble of simulated prices, up to the
  // day it is sold
  const drawn = homePath({ ...h, sale_age: null }, life, s.inflation.mean, prices && smooth(prices));
  const sale = h.sale_age != null ? h.sale_age - life.now + 1 : Infinity;
  const until = (values: (number | null)[]) => values.map((v, i) => (i <= sale ? v : null));
  const drawnYours = drawn.worth.map((v, i) => (v == null ? null : v - drawn.owed[i]!));
  const at = (age: number) => age - life.now + 1; // the first value is today
  const lastHeld = yours.length - 1 - [...yours].reverse().findIndex((v) => v != null);
  const held = yours.some((v) => v != null);
  const sold = lastHeld + 1 === sale;
  const retireEquity = life.retire > life.now ? yours[at(life.retire)] : null;
  const saleWorth = h.sale_age != null && held ? path.worth[lastHeld]! * (1 - h.selling_costs_pct) - path.owed[lastHeld]! : null;
  const middle = Math.max(0, yours.findIndex((v) => v != null));
  const owedAt = middle + Math.max(1, Math.round((Math.min(paidOff, life.horizon) - start) * 0.12));

  const saleAge = h.sale_age ?? life.horizon;
  const close = !owned && saleAge - h.purchase_age < (life.horizon - life.now) * 0.2;
  const handles: Handle[] = [
    ...(owned ? [] : [{
      name: "Age you buy", age: h.purchase_age, text: `Buy ${label(h.purchase_age)}`, min: life.now, max: saleAge - 1,
      side: close ? "left" as const : undefined, onMove: (age: number) => drag({ purchase_age: age }), onDone: commit,
    }]),
    {
      name: "Age you sell", age: saleAge, text: h.sale_age == null ? "Keep For Life" : `Sell ${label(h.sale_age)}`,
      idle: h.sale_age == null, min: start + 1, max: life.horizon, side: close ? "right" as const : undefined,
      onMove: (age: number) => drag({ sale_age: age >= life.horizon ? null : age }), onDone: commit,
    },
  ];

  return (
    <>
      <div className="home-top">
        <Section title="What You Own" info={A.housingEquity}
          actions={retireEquity != null && <span className="home-figure"><span>Yours At Retirement</span><strong>{fmtAbout(retireEquity)}</strong></span>}>
          <AgeChart from={life.now - 1} title="What the home is worth, and how much of it is yours" label={label}
            layers={[
              { kind: "area", tone: "owed", values: until(drawn.worth), base: drawnYours },
              { kind: "area", tone: "yours", values: until(drawnYours) },
              { kind: "line", tone: "yours", values: until(drawnYours) },
            ]}
            names={held ? [
              { text: "Yours", tone: "yours", age: life.now - 1 + lastHeld, at: Math.max(yours[lastHeld]!, 0) * 0.5 },
              ...(path.owed[owedAt] && path.owed[owedAt]! > path.worth[owedAt]! * 0.3
                ? [{ text: "Still Owed", tone: "owed", age: life.now - 1 + owedAt + (life.horizon - life.now) * 0.12,
                  at: yours[owedAt]! + path.owed[owedAt]! * 0.6 }] : []),
            ] : []}
            marks={life.retire > life.now ? [{ age: life.retire, text: "Retire" }] : []}
            handles={handles}
            readout={(i) => {
              const title = i === 0 ? "Today" : axisMode === "age" ? `Age ${life.now - 1 + i}` : label(life.now - 1 + i);
              if (sold && i === lastHeld + 1) return { title, rows: [{ tone: "yours", name: "Sold For", value: fmtAbout(path.worth[lastHeld]) }] };
              if (yours[i] == null) return null;
              return { title, rows: [
                { tone: "plain", name: "Worth", value: fmtAbout(path.worth[i]) },
                ...(path.owed[i]! > 0.5 ? [{ tone: "owed", name: "Owed", value: fmtAbout(path.owed[i]) }] : []),
                { tone: "yours", name: "Yours", value: fmtAbout(yours[i]) },
              ] };
            }} />
        </Section>
        <div className="card home-cost">
          <p className="home-total"><strong>{fmtMoney(cost.total)}</strong> a month</p>
          <Parts items={[
            { name: "Mortgage", note: later != null ? `${fmtMoney(later)} from ${said(start + h.arm_fixed_years)}` : undefined,
              value: cost.mortgage, text: fmtMoney(cost.mortgage), tone: "a" },
            { name: "Property Tax", value: cost.tax, text: fmtMoney(cost.tax), tone: "b" },
            { name: "Repairs", value: cost.repairs, text: fmtMoney(cost.repairs), tone: "c" },
            { name: "Insurance", value: cost.insurance, text: fmtMoney(cost.insurance), tone: "d" },
            { name: "Mortgage Insurance", note: "for the first years", value: cost.pmi, text: fmtMoney(cost.pmi), tone: "e" },
          ]} />
          {cost.mortgage > 0 && (Number.isFinite(paidOff)
            ? outlives && <p className="hint">Paid off at {said(paidOff)}. After that, {fmtMoney(running)} a month.</p>
            : <p className="hint">At this payment the mortgage is never paid off.</p>)}
          <div className="home-cash">
            <span>{owned ? "Yours Today" : "Cash To Buy"}</span>
            <strong>{fmtMoney(owned ? h.home_price - owe : down + closing + points)}</strong>
            <span className="set-hint">{owned
              ? owe > 0 ? `${fmtMoney(owe)} still owed` : "no mortgage"
              : `${fmtShort(down)} down, ${fmtShort(closing)} closing${points > 0 ? `, ${fmtShort(points)} points` : ""}`}</span>
          </div>
        </div>
      </div>

      <div className="card home-sets">
        <section>
          <h3>The Home</h3>
          <SetRow label={owned ? "Value Today" : "Price"} info={owned ? undefined : A.housingValue}>
            <NumberInput money value={h.home_price} step={10000} min={0} onChange={(v) => up({ home_price: v })} />
          </SetRow>
          {!owned && <>
            <SetRow label="Buy At Age">
              <NumberInput className="is-age" lazy value={h.purchase_age} step={1} min={life.now} max={saleAge - 1} onChange={(v) => up({ purchase_age: Math.round(v) })} />
            </SetRow>
            <SetRow label="Down Payment" hint={fmtShort(down)} info="Under 20% adds mortgage insurance.">
              <PercentInput value={h.down_payment_pct} step={5} min={0} max={100} onChange={(v) => up({ down_payment_pct: v })} />
            </SetRow>
          </>}
          <More id="home" now={owned ? `Grows ${plain(h.appreciation_real)} above inflation`
            : `Closing ${plain(h.closing_costs_pct)}, grows ${plain(h.appreciation_real)} above inflation`}>
            {!owned && <>
              <SetRow label="Closing Costs" hint={fmtShort(closing)} info="Title, fees and escrow, as a share of the price.">
                <PercentInput value={h.closing_costs_pct} step={0.5} min={0} onChange={(v) => up({ closing_costs_pct: v })} />
              </SetRow>
              <SetRow label="Paid From" info="Selling brokerage holdings may cause tax. Withdrawal Order uses whichever account comes next.">
                <select value={h.down_payment_account ?? ""} onChange={(e) => up({ down_payment_account: (e.target.value || null) as AccountType | null })}>
                  <option value="">Withdrawal Order</option>
                  {LIQUID.map((a) => <option key={a} value={a}>{ACCOUNT_LABELS[a]}</option>)}
                </select>
              </SetRow>
            </>}
            <SetRow label="Growth Above Inflation" info={A.housingAppreciation}>
              <PercentInput value={h.appreciation_real} step={0.25} onChange={(v) => up({ appreciation_real: v })} />
            </SetRow>
          </More>
        </section>

        <section>
          <h3>The Mortgage</h3>
          {owned ? <>
            <SetRow label="Still Owed" info="From your last statement. Enter 0 if it is paid off.">
              <NumberInput money value={owe} step={5000} min={0} onChange={(v) => up({ owned_balance: v })} />
            </SetRow>
            {owe > 0 && <>
              <SetRow label="Rate"><PercentInput value={h.mortgage_rate} step={0.125} min={0} onChange={(v) => up({ mortgage_rate: v })} /></SetRow>
              <SetRow label="Paid A Month" info="Principal and interest only.">
                <NumberInput money value={Math.round((h.owned_payment ?? 0) / 12)} step={50} min={0} onChange={(v) => up({ owned_payment: v * 12 })} />
              </SetRow>
            </>}
          </> : <>
            <SetRow label={h.loan_type === "arm" ? "First Rate" : "Rate"}>
              <PercentInput value={h.mortgage_rate} step={0.125} min={0} onChange={(v) => up({ mortgage_rate: v })} />
            </SetRow>
            <SetRow label="Length">
              <NumberInput className="is-years" lazy value={h.loan_term_years} step={5} min={1} max={50} suffix="years" onChange={(v) => up({ loan_term_years: Math.round(v) })} />
            </SetRow>
            <SetRow label="Type" info="An adjustable loan keeps its first rate for a while, then changes once to the later rate.">
              <select value={h.loan_type} onChange={(e) => up({ loan_type: e.target.value as "fixed" | "arm" })}>
                <option value="fixed">Fixed Rate</option>
                <option value="arm">Adjustable</option>
              </select>
            </SetRow>
            {h.loan_type === "arm" && <>
              <SetRow label="First Rate Lasts">
                <NumberInput className="is-years" lazy value={h.arm_fixed_years} step={1} min={1} max={h.loan_term_years} suffix="years" onChange={(v) => up({ arm_fixed_years: Math.round(v) })} />
              </SetRow>
              <SetRow label="Later Rate"><PercentInput value={h.arm_reset_rate} step={0.125} min={0} onChange={(v) => up({ arm_reset_rate: v })} /></SetRow>
            </>}
          </>}
          <More id="loan" now={[...(!owned ? [h.points > 0 ? `${h.points} ${h.points === 1 ? "point" : "points"}` : "No points"] : []),
            h.itemize_deductions ? "interest deducted when it helps" : "interest not deducted"].join(", ").replace(/^./, (c) => c.toUpperCase())}>
            {!owned && <SetRow label="Points" hint={points > 0 ? fmtShort(points) : undefined} info="Each point costs 1% of the loan up front for a lower rate.">
              <NumberInput className="is-age" value={h.points} step={0.25} min={0} onChange={(v) => up({ points: v })} />
            </SetRow>}
            {!owned && h.down_payment_pct < 0.2 && <SetRow label="Mortgage Insurance" info={A.housingPmi}>
              <PercentInput value={h.pmi_rate} step={0.05} min={0} onChange={(v) => up({ pmi_rate: v })} />
            </SetRow>}
            <Switch label="Deduct Interest When It Helps" info={A.housingItemize} checked={h.itemize_deductions}
              onChange={(v) => up({ itemize_deductions: v })} />
          </More>
        </section>

        <section>
          <h3>Yearly Costs</h3>
          <SetRow label="Property Tax" hint={fmtShort(cost.tax * 12)} info={A.housingPropertyTax}>
            <PercentInput value={h.property_tax_rate} step={0.1} min={0} onChange={(v) => up({ property_tax_rate: v })} />
          </SetRow>
          <SetRow label="Repairs" hint={fmtShort(cost.repairs * 12)} info="A share of the home's value. 1% is a common estimate.">
            <PercentInput value={h.maintenance_pct} step={0.25} min={0} onChange={(v) => up({ maintenance_pct: v })} />
          </SetRow>
          <SetRow label="Insurance">
            <NumberInput money value={h.insurance_annual} step={100} min={0} onChange={(v) => up({ insurance_annual: v })} />
          </SetRow>
          {owned && running === 0 && (
            <p className="hint">These are 0 because the setup counted them in your living costs. Fill them in only if you take them out there.</p>
          )}
        </section>

        <section>
          <h3>Selling<InfoTip text={A.housingSale} /></h3>
          <Switch label="Sell It One Day" checked={h.sale_age != null}
            onChange={(v) => up({ sale_age: v ? Math.min(Math.max(75, start + 1), life.horizon) : null })} />
          {h.sale_age != null && <>
            <SetRow label="Sell At Age">
              <NumberInput className="is-age" lazy value={h.sale_age} step={1} min={start + 1} max={life.horizon} onChange={(v) => up({ sale_age: Math.round(v) })} />
            </SetRow>
            {saleWorth != null && <SetRow label="You Would Get" info="In today's dollars, after the mortgage and selling costs, before any tax on the gain.">
              <output className="home-gets">{fmtAbout(Math.max(saleWorth, 0))}</output>
            </SetRow>}
            <More id="sale" now={`Into ${ACCOUNT_LABELS[h.sale_proceeds_account]}, ${plain(h.selling_costs_pct)} selling costs`}>
              <SetRow label="Goes Into">
                <select value={h.sale_proceeds_account} onChange={(e) => up({ sale_proceeds_account: e.target.value as AccountType })}>
                  {LIQUID.map((a) => <option key={a} value={a}>{ACCOUNT_LABELS[a]}</option>)}
                </select>
              </SetRow>
              <SetRow label="Selling Costs" info="Agents and closing, as a share of the price.">
                <PercentInput value={h.selling_costs_pct} step={0.5} min={0} onChange={(v) => up({ selling_costs_pct: v })} />
              </SetRow>
              {owned && <SetRow label="What You Paid" info="Used for the tax on the gain. Leave it at 0 to count the gain from today's value.">
                <NumberInput money value={h.owned_purchase_price ?? 0} step={10000} min={0} onChange={(v) => up({ owned_purchase_price: v > 0 ? v : null })} />
              </SetRow>}
              <SetRow label="Tax-Free Gain" info="$250,000 for one person. It doubles in years you file jointly.">
                <NumberInput money value={h.cap_gains_exclusion} step={50000} min={0} onChange={(v) => up({ cap_gains_exclusion: v })} />
              </SetRow>
              <SetRow label="Tax Above That">
                <PercentInput value={h.cap_gains_rate} step={1} min={0} onChange={(v) => up({ cap_gains_rate: v })} />
              </SetRow>
            </More>
          </>}
        </section>
      </div>
    </>
  );
}
