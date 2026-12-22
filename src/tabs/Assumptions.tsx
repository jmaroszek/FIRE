import { useShallow } from "zustand/react/shallow";
import { A } from "../assumptions";
import PartnerCard from "../components/PartnerCard";
import { Choice, Field, Figures, InfoTip, NumberInput, PageHead, PercentInput, Section, Switch, fmtMoney, fmtPct, useView } from "../components/ui";
import { useFresh } from "../components/useFresh";
import { horizonsKey, useStore } from "../store";
import { retireAt } from "../timeline";
import type { AssetParams, Scenario } from "../types";

const VIEWS = [
  { id: "you" as const, label: "You" },
  { id: "partner" as const, label: "Partner" },
  { id: "market" as const, label: "Markets" },
  { id: "advanced" as const, label: "Advanced" },
  { id: "summary" as const, label: "Summary" },
];

export default function Assumptions() {
  const scenario = useStore((s) => s.scenario);
  return scenario && <AssumptionsOf scenario={scenario} />;
}

function AssumptionsOf({ scenario }: { scenario: Scenario }) {
  const view = useView("assumptions", VIEWS);
  return (
    <div className="stack">
      <PageHead title="Assumptions" views={VIEWS} view={view} />
      {view === "you" && <You scenario={scenario} />}
      {view === "partner" && <PartnerCard scenario={scenario} />}
      {view === "market" && <Markets scenario={scenario} />}
      {view === "advanced" && <Advanced scenario={scenario} />}
      {view === "summary" && <Summary scenario={scenario} />}
    </div>
  );
}

function You({ scenario: s }: { scenario: Scenario }) {
  const setScenario = useStore((st) => st.setScenario);
  const up = (patch: Partial<Scenario>) => setScenario({ ...s, ...patch });
  const profile = (patch: Partial<Scenario["profile"]>) => up({ profile: { ...s.profile, ...patch } });
  const sim = (patch: Partial<Scenario["sim"]>) => up({ sim: { ...s.sim, ...patch } });
  return (
    <>
      <Section title="Your Life">
        <div className="fields">
          <Field label="Birth Year">
            <NumberInput className="is-year" lazy ungrouped value={s.profile.birth_year} step={1} min={1920} max={s.sim.start_year - 14} onChange={(v) => profile({ birth_year: Math.round(v) })} />
          </Field>
          <Field label="Retirement Age" info="The year your salary stops. If you have already retired, the age you stopped.">
            <NumberInput className="is-age" lazy value={s.retirement_age} step={1} min={18} max={s.profile.horizon_age} onChange={(v) => setScenario(retireAt(s, Math.round(v)))} />
          </Field>
          <Field label="Plan Until Age">
            <NumberInput className="is-age" lazy value={s.profile.horizon_age} step={1} min={50} max={105} onChange={(v) => profile({ horizon_age: Math.round(v) })} />
          </Field>
          <Field label="State Income Tax" info="One flat rate, for where you expect to live.">
            <PercentInput value={s.profile.state_tax_rate} step={0.5} min={0} onChange={(v) => profile({ state_tax_rate: v })} />
          </Field>
        </div>
      </Section>
      <Section title="What Counts As Success">
        <div className="fields">
          <Field label="Success Rate To Aim For" info="A retirement age works when at least this share of possible futures never runs out of money.">
            <PercentInput value={s.sim.success_threshold} step={1} min={0} max={100} onChange={(v) => sim({ success_threshold: v })} />
          </Field>
          <Field label="Leave Behind At Least" info={A.legacy}>
            <NumberInput money value={s.sim.legacy_target} step={10000} min={0} onChange={(v) => sim({ legacy_target: v })} />
          </Field>
        </div>
      </Section>
      <HowLong scenario={s} />
    </>
  );
}

/** The success rate if the money had to last to other ages. */
function HowLong({ scenario: s }: { scenario: Scenario }) {
  const { raw, computed, run } = useStore(useShallow((st) => ({
    raw: st.horizons, computed: st.horizonsComputedKey, run: st.runHorizons,
  })));
  const horizons = useFresh(horizonsKey(s), computed, raw, run);
  if (horizons && !horizons.cutoffs.length) return null;
  return (
    <Section title="Success If The Money Had To Last Until" info="Pick a plan length you would be comfortable outliving.">
      <Figures items={(horizons?.cutoffs ?? []).map((age) => ({
        label: `Age ${age}${age === s.profile.horizon_age ? ", Your Plan" : ""}`,
        value: fmtPct(horizons!.success[String(age)] ?? horizons!.success[age], 0),
      }))} />
      {!horizons && <span className="hint">Working it out…</span>}
    </Section>
  );
}

function Markets({ scenario: s }: { scenario: Scenario }) {
  const { from, to, taxYear, setScenario } = useStore(useShallow((st) => ({
    from: st.datasetStartYear, to: st.datasetEndYear, taxYear: st.taxBaseYear, setScenario: st.setScenario,
  })));
  const { market } = s;
  const up = (patch: Partial<Scenario["market"]>) => setScenario({ ...s, market: { ...market, ...patch } });
  const asset = (key: "stocks" | "bonds" | "cash", patch: Partial<AssetParams>) => up({ [key]: { ...market[key], ...patch } });
  const history = market.mode === "bootstrap";
  const inflation = s.inflation.mean;
  // History supplies stocks and bonds, unless its average is moved to the entered one. Cash is always entered.
  const own = !history || market.bootstrap_mean_shift;
  const assets = ([["stocks", "Stocks"], ["bonds", "Bonds"], ["cash", "Cash"]] as const).filter(([key]) => key === "cash" || own);
  return (
    <>
      <Section title="Where Returns Come From" info={A.bootstrap}
        actions={<Choice label="Where returns come from" value={market.mode}
          options={[{ value: "bootstrap", label: "Real History" }, { value: "parametric", label: "My Own Averages" }]}
          onChange={(mode) => up({ mode })} />}>
        {history && (
          <div className="fields">
            <Switch label="Use History's Ups And Downs With My Averages" checked={market.bootstrap_mean_shift}
              onChange={(v) => up({ bootstrap_mean_shift: v })} info="Moves history so that its long-run average matches the returns you enter below." />
          </div>
        )}
        <table className="table fit">
          <thead><tr>
            <th /><th>Return A Year<InfoTip text={A.cagr} /></th><th>After Inflation</th><th>Swings<InfoTip text={A.vol} /></th>
          </tr></thead>
          <tbody>
            {assets.map(([key, name]) => (
              <tr key={key}>
                <td className="account-name">{name}{key === "cash" && <InfoTip text={A.cash} />}</td>
                <td><PercentInput label={`${name} return a year`} value={(1 + market[key].real_cagr) * (1 + inflation) - 1} step={0.25}
                  onChange={(v) => asset(key, { real_cagr: (1 + v) / (1 + inflation) - 1 })} /></td>
                <td><PercentInput label={`${name} return after inflation`} value={market[key].real_cagr} step={0.25} onChange={(v) => asset(key, { real_cagr: v })} /></td>
                <td><PercentInput label={`${name} yearly swing`} value={market[key].vol} step={1} min={0} onChange={(v) => asset(key, { vol: v })} /></td>
              </tr>
            ))}
          </tbody>
        </table>
        {!own && <p className="hint">Stocks and bonds follow what really happened{from != null && to != null ? ` from ${from} to ${to}` : ""}.</p>}
      </Section>
      <Section title="Inflation And Fees">
        <div className="fields">
          <Field label="Inflation" info={A.inflation}>
            <PercentInput value={inflation} step={0.25} onChange={(v) => setScenario({ ...s, inflation: { ...s.inflation, mean: v } })} />
          </Field>
          <Field label="Fund Fees" info={A.expenseRatio}>
            <PercentInput value={market.expense_ratio} step={0.01} min={0} onChange={(v) => up({ expense_ratio: v })} />
          </Field>
        </div>
      </Section>
      {taxYear != null && <p className="hint">
        Market history is from Robert Shiller's data{to != null && `, up to ${to}`}. Taxes follow {Math.max(2026, Math.min(s.sim.start_year, taxYear))} law.
      </p>}
    </>
  );
}

function Advanced({ scenario: s }: { scenario: Scenario }) {
  const setScenario = useStore((st) => st.setScenario);
  const sim = (patch: Partial<Scenario["sim"]>) => setScenario({ ...s, sim: { ...s.sim, ...patch } });
  const profile = (patch: Partial<Scenario["profile"]>) => setScenario({ ...s, profile: { ...s.profile, ...patch } });
  const market = (patch: Partial<Scenario["market"]>) => setScenario({ ...s, market: { ...s.market, ...patch } });
  const inflation = (patch: Partial<Scenario["inflation"]>) => setScenario({ ...s, inflation: { ...s.inflation, ...patch } });
  return (
    <>
      <p className="hint">Most plans never need these.</p>
      <Section title="Simulation">
        <div className="fields">
          <Field label="Futures To Try" info="More gives steadier numbers and takes longer.">
            <NumberInput lazy value={s.sim.n_paths} step={500} min={100} max={20000} onChange={(v) => sim({ n_paths: Math.round(v) })} />
          </Field>
          <Field label="Random Seed" info="The same seed always draws the same futures, so two plans can be compared fairly.">
            <NumberInput lazy ungrouped value={s.sim.seed} step={1} min={0} onChange={(v) => sim({ seed: Math.round(v) })} />
          </Field>
          <Field label="Coast Target Age" info="The age your savings would have to carry you from, if you stopped adding to them today.">
            <NumberInput className="is-age" lazy value={s.sim.coast_target_age} step={1} min={18} max={s.profile.horizon_age} onChange={(v) => sim({ coast_target_age: Math.round(v) })} />
          </Field>
          <Field label="Life Expectancy" info="Used for how likely you are to outlive the money. The success rate always runs to the end of your plan.">
            <select value={s.profile.life_table ?? "average"} onChange={(e) => profile({ life_table: e.target.value as Scenario["profile"]["life_table"] })}>
              <option value="average">Average</option>
              <option value="female">Female</option>
              <option value="male">Male</option>
            </select>
          </Field>
        </div>
      </Section>
      <Section title="Taxes On Investments">
        <div className="fields">
          <Field label="Stock Dividends" info="Paid by stocks in your brokerage account and taxed each year. Part of the stock return, not extra.">
            <PercentInput value={s.market.dividend_yield} step={0.1} min={0} onChange={(v) => market({ dividend_yield: v })} />
          </Field>
          <Field label="Bond Interest" info="Paid by bonds in your brokerage account and taxed as income each year. Part of the bond return, not extra. This is why bonds usually belong in a traditional account.">
            <PercentInput value={s.market.bond_yield ?? 0.04} step={0.1} min={0} onChange={(v) => market({ bond_yield: v })} />
          </Field>
          <Switch label="My State Taxes Social Security" info="Most states do not." checked={s.profile.state_taxes_ss ?? false}
            onChange={(v) => profile({ state_taxes_ss: v })} />
        </div>
      </Section>
      {s.market.mode === "parametric" && <Section title="How Inflation Moves">
        <div className="fields">
          <Field label="Swings"><PercentInput value={s.inflation.sigma} step={0.25} min={0} onChange={(v) => inflation({ sigma: v })} /></Field>
          <Field label="Persistence" info="How much of one year's inflation carries into the next, from 0 to 0.95.">
            <NumberInput className="is-age" value={s.inflation.persistence} step={0.05} min={0} max={0.95} onChange={(v) => inflation({ persistence: v })} />
          </Field>
        </div>
      </Section>}
    </>
  );
}

function Summary({ scenario: s }: { scenario: Scenario }) {
  const result = useStore((st) => st.result);
  const assets = s.accounts.reduce((a, x) => a + x.balance, 0);
  const debt = (s.liabilities ?? []).reduce((a, l) => a + l.balance, 0);
  const three = (o: { stocks: number; bonds: number; cash: number }, digits: number) =>
    [o.stocks, o.bonds, o.cash].map((v) => fmtPct(v, digits)).join(" / ");
  const { conversion_rule: rule, social_security: ss, spending_strategy: spend } = s;
  const phases = (s.allocation_schedule ?? []).length;
  const ownMixes = Object.values(s.pool_allocations ?? {}).some(Boolean) || (s.pool_allocation_schedule ?? []).length > 0;
  const groups: { title: string; rows: [string, string][] }[] = [
    { title: "You And Markets", rows: [
      ["Born", String(s.profile.birth_year)], ["Retire At", String(s.retirement_age)], ["Plan Until", String(s.profile.horizon_age)],
      ["Taxes Filed", s.partner?.enabled ? "Jointly" : "Single"], ["State Income Tax", fmtPct(s.profile.state_tax_rate)],
      ["Returns", s.market.mode === "bootstrap" ? "Real history" : "Own averages"],
      ["Stocks / Bonds / Cash Return", three({ stocks: s.market.stocks.real_cagr, bonds: s.market.bonds.real_cagr, cash: s.market.cash.real_cagr }, 1)],
      ["Stocks / Bonds / Cash Held", three(s.allocation, 0) + (phases ? `, ${phases} later change${phases > 1 ? "s" : ""}` : "") + (ownMixes ? ", own mixes" : "")],
      ["Inflation", fmtPct(s.inflation.mean)],
    ] },
    { title: "Money", rows: [
      ["Salary", fmtMoney(s.income.gross_salary)], ["Other Income Sources", String((s.income_streams ?? []).length)],
      ["Accounts", fmtMoney(assets)], ["Loans", fmtMoney(debt)],
      ["Spending Rule", spend.kind === "constant_dollar" ? "Follow the plan" : `Percent of savings, ${spend.rate_mode === "vpw" ? "rising" : "fixed"}`],
    ] },
    { title: "Tax And Health", rows: [
      ["Roth Conversions", rule.kind === "none" ? "None" : rule.kind === "fixed" ? `${fmtMoney(rule.annual_amount ?? 0)} a year`
        : rule.bracket_top === "custom" ? `Up to ${fmtMoney(rule.custom_top ?? 0)}` : rule.bracket_top === "std_deduction" ? "No-tax amount" : `Fill ${rule.bracket_top}%`],
      ["Social Security At 67", ss.benefit_mode === "estimated" ? (result ? `${fmtMoney(result.ss_estimated_monthly_at_fra)} a month, estimated` : "Estimated") : `${fmtMoney(ss.monthly_at_fra)} a month`],
      ["Claimed At", String(ss.claiming_age)], ["Insurance Subsidy", s.aca.enabled ? "On" : "Off"], ["Medicare Surcharge", s.irmaa.enabled ? "On" : "Off"],
      ["Medical Paid From HSA", fmtPct(s.hsa.utilization, 0)],
      ["Success To Aim For", fmtPct(s.sim.success_threshold, 0)], ["Futures Tried", s.sim.n_paths.toLocaleString()],
    ] },
  ];
  return (
    <div className="columns">
      {groups.map((g) => (
        <Section key={g.title} title={g.title}>
          <table className="table"><tbody>
            {g.rows.map(([label, value]) => <tr key={label}><td className="detail-word">{label}</td><td className="is-number">{value}</td></tr>)}
          </tbody></table>
        </Section>
      ))}
    </div>
  );
}
