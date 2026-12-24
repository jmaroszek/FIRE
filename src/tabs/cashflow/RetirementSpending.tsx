import { useState } from "react";
import { useShallow } from "zustand/react/shallow";
import { A } from "../../assumptions";
import { SpendingPreviewChart } from "../../components/charts";
import { Choice, Field, Figures, PercentInput, Section, Switch, Working, fmtAbout, fmtMoney, fmtPct } from "../../components/ui";
import { useFresh } from "../../components/useFresh";
import { PENALTY_FREE_AGE } from "../../constants";
import { housingDerived } from "../../housing";
import { median } from "../../math";
import { isRetired } from "../../stage";
import { maxSpendKey, useStore } from "../../store";
import { activeIn } from "../../timeline";
import type { Scenario } from "../../types";
import Meter from "./Meter";

const HEALTHY_UNTIL = 75;

export default function RetirementSpending({ scenario: s }: { scenario: Scenario }) {
  const { result, axisMode, setScenario, rawMax, maxKey, runMax } = useStore(useShallow((st) => ({
    result: st.result, axisMode: st.axisMode, setScenario: st.setScenario,
    rawMax: st.maxspend, maxKey: st.maxspendComputedKey, runMax: st.runMaxSpend,
  })));
  const [more, setMore] = useState(false);
  const max = useFresh(maxSpendKey(s), maxKey, rawMax, runMax);
  const retired = isRetired(s);
  const now = s.sim.start_year - s.profile.birth_year;
  const from = Math.max(s.retirement_age, now);

  const spending = result ? result.expenses_median_real.map((v, i) => v + (result.healthcare?.net_cost_real?.[i] ?? 0)) : [];
  const at = result ? result.ages.findIndex((a) => a >= s.retirement_age) : -1;
  const later = at >= 0 ? spending.slice(at) : [];
  const total = spending.reduce((a, b) => a + b, 0);
  const early = spending.reduce((a, v, i) => a + (result!.ages[i] <= HEALTHY_UNTIL ? v : 0), 0);

  const home = s.housing ? housingDerived(s.housing, now, s.profile.horizon_age) : null;
  const planned = [...s.expense_streams, ...(s.medical_streams ?? [])]
    .reduce((a, e) => a + (activeIn(e, from) ? e.annual : 0), 0)
    + (home?.expenses ?? []).reduce((a, e) => a + (e.startAge <= from && from <= e.endAge ? e.annualToday : 0), 0);
  const funded = at >= 0 ? spending[at] ?? 0 : null;
  const short = funded != null && planned > 0 && funded < planned * 0.85;

  const ss = s.spending_strategy;
  const set = (patch: Partial<Scenario["spending_strategy"]>) => setScenario({ ...s, spending_strategy: { ...ss, ...patch } });
  const guard = s.guardrails;
  const setGuard = (patch: Partial<Scenario["guardrails"]>) => setScenario({ ...s, guardrails: { ...guard, ...patch } });
  const steady = ss.kind === "constant_dollar";
  const loans = (s.liabilities ?? []).some((l) => l.balance > 0) || (home?.mortgage.loanToday ?? 0) > 0;
  const limit = (label: string, info: string | undefined, amount: number, plan: number, capped?: boolean) => {
    const room = amount - plan;
    const most = Math.max(amount, plan, 1) * 1.15;
    // the two are shown to three figures, so a difference below that is no difference
    const even = Math.abs(room) < plan * 0.005;
    const gap = fmtMoney(Number(Math.abs(room).toPrecision(2)));
    return <Meter label={label} info={info} value={amount / most} tone={even || room > 0 ? "good" : room > plan * -0.05 ? "close" : "short"}
      mark={{ at: plan / most, label: `Your plan ${fmtAbout(plan)}` }} figure={<>{fmtAbout(amount)}{capped && " or more"}</>}
      sub={even ? "About what you plan" : room > 0 ? `${gap} a year to spare` : `You plan ${gap} a year more`} />;
  };

  return (
    <>
      <Figures items={[
        { label: "Typical year", value: result ? fmtAbout(median(later)) : "…", sub: `a year, age ${from} to ${s.profile.horizon_age}` },
        { label: `Spent by ${HEALTHY_UNTIL}`, value: result && total > 0 ? fmtPct(early / total, 0) : "…", sub: "of all your spending from today",
          info: "Bill Perkins' idea: money buys more while you are healthy enough to use it." },
        { label: "Whole retirement", value: result ? fmtAbout(later.reduce((a, b) => a + b, 0)) : "…", sub: "in today's dollars" },
      ]} />
      <Section title="The most you could spend" info={A.maxSpendRetire}>
        {max ? <div className="cf-meters is-wide">
          {!retired && limit("Every year from now", A.maxSpend, max.working_max_total_annual ?? max.working_max_living_annual ?? max.max_living_annual,
            max.working_base_total_annual ?? max.working_base_living_annual ?? max.base_living_annual, max.capped)}
          {limit(retired ? "Every year" : "In retirement only", loans ? "Loan payments are included." : undefined,
            max.retirement_max_total_annual ?? max.retirement_max_living_annual,
            max.base_total_annual ?? max.base_living_annual, max.retirement_capped)}
        </div> : <Working />}
      </Section>
      <Section title="How spending reacts to markets" info={A.spendingStrategy}
        actions={<Choice label="Spending rule" value={ss.kind as "constant_dollar" | "percent_portfolio"}
          options={[{ value: "constant_dollar", label: "Follow my plan" }, { value: "percent_portfolio", label: "Percent of savings" }]}
          onChange={(kind) => set({ kind })} />}>
        {steady ? (
          <div className="fields">
            <Switch label="Trim after bad markets" info={A.guardrails} checked={guard.enabled} onChange={(enabled) => setGuard({ enabled })} />
            {guard.enabled && <>
              <Field label="Cut by" info="Taken off flexible spending each time.">
                <PercentInput value={guard.cut} step={2.5} min={0} onChange={(v) => setGuard({ cut: v })} />
              </Field>
              <Field label="Never below" info="A share of your planned flexible spending.">
                <PercentInput value={guard.floor_mult} step={5} min={0} onChange={(v) => setGuard({ floor_mult: v })} />
              </Field>
              <button type="button" className="ghost" aria-expanded={more} onClick={() => setMore(!more)}>{more ? "Fewer options" : "More options"}</button>
              {more && <div className="fields cf-more">
                <Field label="React when off by" info="How far the withdrawal rate may drift from where it started before spending changes.">
                  <PercentInput value={guard.band} step={5} min={0} onChange={(v) => setGuard({ band: v })} />
                </Field>
                <Field label="Restore by" info="Added back each time markets give room.">
                  <PercentInput value={guard.boost} step={2.5} min={0} onChange={(v) => setGuard({ boost: v })} />
                </Field>
                <Field label="Never above" info="A share of your planned flexible spending. Over 100% lets a good market raise it past the plan.">
                  <PercentInput value={guard.cap_mult} step={5} min={0} onChange={(v) => setGuard({ cap_mult: v })} />
                </Field>
              </div>}
            </>}
          </div>
        ) : (
          <div className="fields">
            <Field label="Rate" info="Fixed takes the same share each year. Rising takes more with age, so that the money is used by the end of the plan.">
              <select value={ss.rate_mode} onChange={(e) => set({ rate_mode: e.target.value as typeof ss.rate_mode })}>
                <option value="fixed">Fixed</option>
                <option value="vpw">Rising with age</option>
              </select>
            </Field>
            {ss.rate_mode === "fixed"
              ? <Field label="Share spent each year" info="Of the savings you can reach without a penalty. Before 59½ that leaves out most retirement accounts.">
                  <PercentInput value={ss.rate} step={0.25} min={0} onChange={(v) => set({ rate: v })} />
                </Field>
              : <Field label="Return assumed" info="After inflation. A higher figure spends more in the early years.">
                  <PercentInput value={ss.vpw_real_return} step={0.25} onChange={(v) => set({ vpw_real_return: v })} />
                </Field>}
            <Field label="Smoothing" info="How much of last year's spending carries into this year's. 0% follows the market fully.">
              <PercentInput value={ss.smoothing} step={5} min={0} max={100} onChange={(v) => set({ smoothing: v })} />
            </Field>
            <Switch label="Keep within limits" info="Holds flexible spending between a low and a high share of your plan."
              checked={ss.bounded} onChange={(bounded) => set({ bounded })} />
            {ss.bounded && <>
              <Field label="Never below"><PercentInput value={ss.floor_mult} step={5} min={0} onChange={(v) => set({ floor_mult: v })} /></Field>
              <Field label="Never above"><PercentInput value={ss.ceiling_mult} step={5} min={0} onChange={(v) => set({ ceiling_mult: v })} /></Field>
            </>}
          </div>
        )}
        {short && !steady && (
          <p className="note">
            This funds {fmtMoney(funded!)} {retired ? "this year" : `at ${from}`}, below the {fmtMoney(planned)} you plan.{" "}
            {s.retirement_age < PENALTY_FREE_AGE
              ? "The limit is how much you can reach before 59½, so a higher rate will not help. More in brokerage or Roth accounts would."
              : "A higher rate, or following your plan, would fund it."}
          </p>
        )}
        {result ? <SpendingPreviewChart result={result} axisMode={axisMode} retirementAge={from} /> : <Working />}
      </Section>
    </>
  );
}
