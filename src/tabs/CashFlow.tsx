import React, { useEffect, useState } from "react";
import { A } from "../assumptions";
import {
  SpendingActualsChart, SpendingPreviewChart,
} from "../components/charts";
import TimelineEditor from "../components/TimelineEditor";
import {
  Field, HeroRow, HeroStat, InfoTip, MixPanel, NumberInput, PercentInput,
  Section, SectionNav, Stat, fmtMoney, fmtPct,
} from "../components/ui";
import { KIND_META, KIND_ORDER, displayKindOf, newEventOf, type DisplayKind } from "../events";
import { housingDerived } from "../housing";
import { claimingShare } from "../quickPlan";
import { useShallow } from "zustand/react/shallow";
import { HSA_PENALTY_FREE_AGE, PENALTY_FREE_AGE } from "../constants";
import { partnerDates } from "../partner";
import { currentSpending, invested, isRetired } from "../stage";
import { api } from "../api";
import { median } from "../math";
import {
  activeAt as expenseActiveAt,
  expenseEssentialAt,
  expenseGroups,
  expenseTotalAt,
  moveExpenseSection,
  moveExpenseWithinSection,
  newExpenseSection,
  newExpenseStream,
  removeExpenseSection,
  sortExpensesWithinSections,
  type ExpenseGroup,
} from "../expenseSections";
import { maxSpendKey, stressKey, useStore } from "../store";
import type {
  AccountType, ExpenseStream, FireEvent, IncomeStream, Scenario, StressEarliestResult,
} from "../types";

/** Section heading that doubles as a scroll anchor for the in-page sub-nav. */
function Head({ id, children }: { id: string; children: React.ReactNode }) {
  return <h2 className="group-title" id={id} style={{ scrollMarginTop: 96 }}>{children}</h2>;
}

/** Age ranges in the income/expense tables are inclusive on both endpoints. */
const ageRangeTip =
  "Both ends inclusive — 30–40 runs from the year you turn 30 through the year you turn 40 (11 years).";

/** What a spending limit is measured against: the plan's own total. */
const spendMultiple = (max: number, planned: number, loans: boolean, capped?: boolean): string =>
  `${(max / Math.max(planned, 1)).toFixed(2)}× the ${fmtMoney(planned)} you plan${loans ? ", with loan payments" : ""}${capped ? " (capped 8×)" : ""}`;

/** PIA adjustment by claiming age, FRA=67 — mirrors SS_CLAIMING_FACTORS in the
 * engine (scenario.py). Only the three signpost ages are shown in the tile table. */
const SS_KEY_CLAIM_AGES: { age: number; factor: number; note?: string }[] = [
  { age: 62, factor: 0.70, note: "Earliest" },
  { age: 67, factor: 1.00, note: "Full" },
  { age: 70, factor: 1.24, note: "Latest" },
];

/** One editable row in the Life Events list. The crash/allocation branches stay
 * editable for existing events, but both are dropped from the add menu (better
 * stress tools live on Freedom; allocation glides live on Accounts). */
function EventRow({ ev, index }: { ev: FireEvent; index: number }) {
  const scenario = useStore((s) => s.scenario)!;
  const setScenario = useStore((s) => s.setScenario);
  const kind = displayKindOf(ev);
  const meta = KIND_META[kind];
  const evAge = ev.age ?? ((ev.year ?? scenario.sim.start_year) - scenario.profile.birth_year);

  const up = (patch: Partial<FireEvent>) => {
    const events = scenario.events.map((e, j) => (j === index ? { ...e, ...patch } : e));
    setScenario({ ...scenario, events });
  };
  const remove = () =>
    setScenario({ ...scenario, events: scenario.events.filter((_, j) => j !== index) });

  return (
    <div className="event-row">
      <Field label="Type">
        <span className="event-chip" style={{ background: meta.color + "22", color: meta.color }}>
          {meta.label}
        </span>
      </Field>
      <Field label="Name">
        <input className="event-name" value={ev.name} placeholder="Name"
          onChange={(e) => up({ name: e.target.value })} />
      </Field>
      <Field label="Age">
        <NumberInput value={ev.age ?? (ev.year ?? scenario.sim.start_year) - scenario.profile.birth_year}
          step={1} onChange={(v) => up({ age: v, year: null })} />
      </Field>
      {(kind === "expense" || kind === "income" || kind === "recurring") && (
        <>
          <Field label="Amount">
            <NumberInput value={Math.abs(ev.amount)} step={kind === "recurring" ? 1000 : 5000} min={0}
              onChange={(v) => up({ amount: kind === "income" ? -Math.abs(v) : Math.abs(v) })} />
          </Field>
          {kind === "recurring" && (
            <>
              <Field label="Every (Years)">
                <NumberInput value={ev.interval_years ?? 3} step={1} min={1}
                  onChange={(v) => up({ interval_years: Math.max(1, Math.round(v)) })} />
              </Field>
              <Field label="Until Age">
                <NumberInput value={ev.end_age ?? scenario.profile.horizon_age} step={1}
                  onChange={(v) => up({ end_age: v })} />
              </Field>
            </>
          )}
          <Field label={kind === "income" ? "Deposit Into" : "Pay From"}>
            <select value={ev.account ?? ""} onChange={(e) =>
              up({ account: (e.target.value || null) as AccountType | null })}>
              <option value="">{kind === "income" ? "Brokerage (Default)" : "Withdrawal Policy"}</option>
              <option value="cash">Cash</option>
              <option value="taxable">Brokerage</option>
              {kind === "income" && <option value="roth_ira">Roth IRA</option>}
              {/* Traditional/HSA before their penalty-free ages cause a 10% penalty
                  (which the engine counts as a path failure), so they're only
                  offered once the event is old enough — but a value already set is
                  never hidden out from under the user. (Recurring keys off its
                  first occurrence age, the conservative gate.) */}
              {(kind === "expense" || kind === "recurring") && (evAge >= PENALTY_FREE_AGE || ev.account === "trad_401k") &&
                <option value="trad_401k">Traditional{evAge < PENALTY_FREE_AGE ? " (early — penalty)" : ""}</option>}
              {(kind === "expense" || kind === "recurring") && <option value="roth_ira">Roth</option>}
              {(kind === "expense" || kind === "recurring") && (evAge >= HSA_PENALTY_FREE_AGE || ev.account === "hsa") &&
                <option value="hsa">HSA{evAge < HSA_PENALTY_FREE_AGE ? " (pre-65 — penalty)" : ""}</option>}
            </select>
          </Field>
        </>
      )}
      {kind === "crash" && (
        <>
          <Field label="Stock Return">
            <PercentInput value={ev.stock_return ?? -0.35} step={5}
              onChange={(v) => up({ stock_return: v })} />
          </Field>
          <Field label="Bond Return">
            <PercentInput value={ev.bond_return ?? 0} step={1}
              onChange={(v) => up({ bond_return: v })} />
          </Field>
        </>
      )}
      {kind === "salary" && (
        <>
          <Field label="New Gross Salary (Today's $)">
            <NumberInput value={ev.overrides?.gross_salary ?? 0} step={5000}
              onChange={(v) => up({ overrides: { ...ev.overrides, gross_salary: v } })} />
          </Field>
          <Field label="Raise / Yr">
            <PercentInput value={ev.overrides?.salary_real_growth ?? scenario.income.real_growth}
              step={0.25}
              onChange={(v) => up({ overrides: { ...ev.overrides, salary_real_growth: v } })} />
          </Field>
        </>
      )}
      {kind === "allocation" && (
        <Field label="Stocks % (Rest To Bonds)">
          <PercentInput
            value={ev.overrides?.allocation?.stocks ?? scenario.allocation.stocks}
            step={5}
            onChange={(v) =>
              up({ overrides: { allocation: { stocks: v, bonds: Math.max(0, 1 - v), cash: 0 } } })} />
        </Field>
      )}
      <button className="ghost event-remove" onClick={remove}>✕</button>
    </div>
  );
}

function ExpenseGroupBlock(props: {
  group: ExpenseGroup;
  sectionIndex: number;
  sectionCount: number;
  startAge: number;
  horizonAge: number;
  previewAge: number;
  onSectionName: (sectionId: string, name: string) => void;
  onSectionCollapsed: (sectionId: string, collapsed: boolean) => void;
  onSectionMove: (sectionId: string, dir: -1 | 1) => void;
  onSectionRemove: (sectionId: string) => void;
  onAddStream: (sectionId: string | null) => void;
  onStreamPatch: (streamId: string, patch: Partial<ExpenseStream>) => void;
  onStreamMove: (streamId: string, dir: -1 | 1) => void;
  onStreamRemove: (streamId: string) => void;
}) {
  const {
    group, sectionIndex, sectionCount, startAge, horizonAge, previewAge,
    onSectionName, onSectionCollapsed, onSectionMove, onSectionRemove,
    onAddStream, onStreamPatch, onStreamMove, onStreamRemove,
  } = props;
  const mixAge = Math.min(...group.streams.map((e) => e.start_age ?? startAge));
  const mixStreams = group.streams.filter((e) => expenseActiveAt(mixAge, e.start_age, e.end_age));
  const sectionMixTotal = mixStreams.reduce((total, e) => total + e.annual, 0);
  const expMax = Math.max(0, ...mixStreams.map((e) => e.annual));
  const expTotal = expenseTotalAt(group.streams, startAge);
  const previewTotal = expenseTotalAt(group.streams, previewAge);
  const expEssential = expenseEssentialAt(group.streams, startAge);
  const collapsed = group.manual && group.collapsed;

  return (
    <div className="expense-section">
      <div className="expense-section-head">
        {group.manual ? (
          <button className="ghost expense-section-toggle"
            title={collapsed ? "Expand section" : "Collapse section"}
            onClick={() => onSectionCollapsed(group.id!, !collapsed)}>
            {collapsed ? "▸" : "▾"}
          </button>
        ) : (
          <span className="expense-section-spacer" />
        )}
        {group.manual ? (
          <input className="expense-section-name" value={group.name}
            onChange={(e) => onSectionName(group.id!, e.target.value)} />
        ) : (
          <span className="expense-section-title">{group.name}</span>
        )}
        <span className="expense-section-summary">
          {group.streams.length} stream{group.streams.length === 1 ? "" : "s"} · {fmtMoney(expTotal)}/yr now · {fmtMoney(previewTotal)}/yr at age {previewAge}
        </span>
        <span className="expense-section-actions">
          {group.manual && (
            <>
              <span className="pair expense-section-move">
                <button className="ghost" disabled={sectionIndex === 0}
                  title="Move section up" onClick={() => onSectionMove(group.id!, -1)}>↑</button>
                <button className="ghost" disabled={sectionIndex === sectionCount - 1}
                  title="Move section down" onClick={() => onSectionMove(group.id!, 1)}>↓</button>
              </span>
              <button className="ghost" title="Move streams to Unsectioned and remove this section"
                onClick={() => onSectionRemove(group.id!)}>✕</button>
            </>
          )}
        </span>
      </div>
      {!collapsed && (
        <>
          {group.streams.length > 0 ? (
            <table className="table expense-table">
              <thead>
                <tr>
                  <th>Name</th><th>$ / Yr</th><th>Ages<InfoTip text={ageRangeTip} /></th>
                  <th className="essential-col">Essential<InfoTip text="Essential streams are exempt from guardrail spending cuts." /></th>
                  <th className="mixcol">Spending Mix<InfoTip text="Each stream's share of this section's spending at the earliest start age in the section. Streams that begin later show their start age instead of joining that baseline mix." /></th>
                  <th /><th />
                </tr>
              </thead>
              <tbody>
                {group.streams.map((e, i) => (
                  <tr key={e.id ?? i}>
                    <td className="namecell"><input value={e.name}
                      onChange={(ev) => onStreamPatch(e.id!, { name: ev.target.value })} /></td>
                    <td><NumberInput value={e.annual} step={500}
                      onChange={(v) => onStreamPatch(e.id!, { annual: v })} /></td>
                    <td className="agecell">
                      <NumberInput value={e.start_age ?? startAge} step={1}
                        onChange={(v) => onStreamPatch(e.id!, { start_age: v })} />
                      –
                      <NumberInput value={e.end_age ?? horizonAge} step={1}
                        onChange={(v) => onStreamPatch(e.id!, { end_age: v })} />
                    </td>
                    <td className="essential-col"><input type="checkbox" checked={e.essential}
                      onChange={(ev) => onStreamPatch(e.id!, { essential: ev.target.checked })} /></td>
                    <td className="mixcell">
                      {e.annual > 0 && expenseActiveAt(mixAge, e.start_age, e.end_age) && (
                        <span className="mixbar-inline">
                          <span className="mixbar-track">
                            <span className="mixbar-fill" style={{
                              width: `${expMax > 0 ? (e.annual / expMax) * 100 : 0}%`,
                              background: "#58a6ff", opacity: e.essential ? 1 : 0.5 }} />
                          </span>
                          <span className="mixbar-val">{fmtPct(sectionMixTotal > 0 ? e.annual / sectionMixTotal : 0, 0)}</span>
                        </span>
                      )}
                      {e.annual > 0 && !expenseActiveAt(mixAge, e.start_age, e.end_age) && (
                        <span className="mix-future">
                          {(e.start_age ?? startAge) > mixAge
                            ? `starts age ${e.start_age}` : `ended age ${e.end_age}`}
                        </span>
                      )}
                    </td>
                    <td>
                      <span className="pair">
                        <button className="ghost" disabled={i === 0}
                          onClick={() => onStreamMove(e.id!, -1)}>↑</button>
                        <button className="ghost" disabled={i === group.streams.length - 1}
                          onClick={() => onStreamMove(e.id!, 1)}>↓</button>
                      </span>
                    </td>
                    <td><button className="ghost" onClick={() => onStreamRemove(e.id!)}>✕</button></td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : (
            <p className="hint expense-empty">No streams in this section yet.</p>
          )}
          <div className="expense-section-add">
            <button className="ghost" onClick={() => onAddStream(group.id)}>+ Add Stream</button>
          </div>
        </>
      )}
      {!collapsed && expTotal > 0 && (
        <div className="expense-section-foot">
          {fmtMoney(expTotal)}/yr active now · {fmtPct(expEssential / expTotal, 0)} essential
        </div>
      )}
    </div>
  );
}

export default function CashFlow() {
  const scenario = useStore((s) => s.scenario);
  return scenario && <CashFlowOf scenario={scenario} />;
}

function CashFlowOf({ scenario }: { scenario: Scenario }) {
  const { result, axisMode, categories, snapshots,
          maxspend: rawMaxspend, maxspendComputedKey, runMaxSpend, maxspendLoading,
          stress: rawStress, stressComputedKey, stressLoading, runStress } = useStore(useShallow((s) => ({
    result: s.result, axisMode: s.axisMode,
    categories: s.categories, snapshots: s.snapshots,
    maxspend: s.maxspend, maxspendComputedKey: s.maxspendComputedKey,
    runMaxSpend: s.runMaxSpend, maxspendLoading: s.maxspendLoading,
    stress: s.stress, stressComputedKey: s.stressComputedKey,
    stressLoading: s.stressLoading, runStress: s.runStress,
  })));
  const setScenario = useStore((s) => s.setScenario);
  const setTab = useStore((s) => s.setTab);
  const [addKind, setAddKind] = useState<DisplayKind>("expense");
  const [expensePreviewAge, setExpensePreviewAge] = useState<number | null>(null);
  const s = scenario;
  const up = (patch: Partial<Scenario>) => setScenario({ ...s, ...patch });
  const startAge = s.sim.start_year - s.profile.birth_year;
  const retired = isRetired(s);
  const previewAge = expensePreviewAge ?? (retired ? Math.min(startAge + 10, s.profile.horizon_age) : s.retirement_age);
  const groupedExpenses = expenseGroups(s);
  const canSortExpenses = groupedExpenses.some((group) => group.streams.length > 1);
  // Read-only primitives the Housing config generates (mortgage, purchase/sale,
  // carrying costs), surfaced here so the home shows up where users expect it.
  const derivedHousing = s.housing ? housingDerived(s.housing, startAge, s.profile.horizon_age) : null;
  const midCareer = Math.max(startAge, Math.round((startAge + s.retirement_age) / 2));
  const [shockAge, setShockAge] = useState(midCareer);
  const [shockDur, setShockDur] = useState(1);
  const maxspendCurrentKey = maxSpendKey(s);
  const stressCurrentKey = stressKey(s, shockAge, shockDur);
  const maxspend = maxspendComputedKey === maxspendCurrentKey ? rawMaxspend : null;
  const stress = stressComputedKey === stressCurrentKey ? rawStress : null;
  // Earliest-retirement-age-under-shock is a full age sweep (~seconds), so it's
  // on-demand rather than auto-run. Cleared on any scenario or shock-param change
  // so a stale answer never lingers.
  const [stressEarliest, setStressEarliest] = useState<StressEarliestResult | null>(null);
  const [stressEarliestLoading, setStressEarliestLoading] = useState(false);
  useEffect(() => { setStressEarliest(null); }, [scenario, shockAge, shockDur]);
  const runStressEarliest = async () => {
    setStressEarliestLoading(true);
    try { setStressEarliest(await api.stressEarliest(s, shockAge, shockDur)); }
    finally { setStressEarliestLoading(false); }
  };

  // Headroom & Resilience tiles compute automatically (like the Freedom tab),
  // showing a spinner instead of waiting on a manual button, but only when the
  // visible request key is stale.
  useEffect(() => {
    if (maxspendComputedKey !== maxspendCurrentKey) void runMaxSpend();
  }, [scenario, maxspendComputedKey, maxspendCurrentKey, runMaxSpend]);
  useEffect(() => {
    if (!retired && stressComputedKey !== stressCurrentKey) void runStress(shockAge, shockDur);
  }, [scenario, retired, stressComputedKey, stressCurrentKey, runStress, shockAge, shockDur]);

  const upStream = (id: string, patch: Partial<ExpenseStream>) =>
    up({ expense_streams: s.expense_streams.map((e) => (e.id === id ? { ...e, ...patch } : e)) });
  const upExpenseSection = (id: string, patch: Partial<Scenario["expense_sections"][number]>) =>
    up({ expense_sections: (s.expense_sections ?? []).map((section) =>
      section.id === id ? { ...section, ...patch } : section) });
  const addExpenseStream = (sectionId: string | null) =>
    up({ expense_streams: [...s.expense_streams, newExpenseStream(sectionId, s.expense_streams)] });
  const sortExpensesByAmount = () =>
    setScenario(sortExpensesWithinSections(s, (a, b) => b.annual - a.annual));
  // Order by when each stream comes online (largest-first within the same start
  // age), so staggered expenses read top-to-bottom in the order they begin.
  const sortExpensesByAge = () =>
    setScenario(sortExpensesWithinSections(s, (a, b) =>
      (a.start_age ?? startAge) - (b.start_age ?? startAge) || b.annual - a.annual));
  const sortExpensesByEssential = () =>
    setScenario(sortExpensesWithinSections(s, (a, b) =>
      Number(b.essential) - Number(a.essential) || b.annual - a.annual));
  const upIncome = (i: number, patch: Partial<IncomeStream>) =>
    up({ income_streams: (s.income_streams ?? []).map((e, j) => (j === i ? { ...e, ...patch } : e)) });
  const ss = s.spending_strategy;

  // ---- section hero metrics (always-on; from scenario + median result) -------
  const activeNow = (start?: number | null, end?: number | null) =>
    (start ?? startAge) <= startAge && startAge <= (end ?? 999);
  const bonusNow = s.income.bonus ?? 0;
  const activeIncomeStreams = (s.income_streams ?? []).filter((i) => activeNow(i.start_age, i.end_age));
  const spouse = s.partner?.enabled && partnerDates(s)!.retires > startAge ? s.partner.income : null;
  const partnerPay = spouse ? spouse.gross_salary + (spouse.bonus ?? 0) : 0;
  const grossIncomeNow = s.income.gross_salary + bonusNow + partnerPay
    + activeIncomeStreams.reduce((a, i) => a + i.annual, 0);
  const retiredIncome = partnerPay + activeIncomeStreams.reduce((a, i) => a + i.annual, 0) + (result?.ss_income_median_real[0] ?? 0);
  const savings = invested(s);
  const drawNow = Math.max(0, currentSpending(s) - retiredIncome);
  const drawRate = savings > 0 ? drawNow / savings : 0;
  const nActiveStreams = activeIncomeStreams.length;
  const plannedSpendNow =
    s.expense_streams.filter((e) => activeNow(e.start_age, e.end_age)).reduce((a, e) => a + e.annual, 0)
    + (s.medical_streams ?? []).filter((e) => activeNow(e.start_age, e.end_age)).reduce((a, e) => a + e.annual, 0);
  const contribNow = result
    ? Object.values(result.investing_real ?? {}).reduce((sum, arr) => sum + (arr?.[0] ?? 0), 0) : 0;
  // Savings rate is measured against after-tax (take-home) income — gross minus
  // this year's modeled income + payroll tax (median path) — not gross, so it
  // reflects the share of spendable money you choose to invest.
  const taxNow = result?.taxes_median_real?.[0] ?? 0;
  const afterTaxIncomeNow = Math.max(0, grossIncomeNow - taxNow);
  const savingsRate = afterTaxIncomeNow > 0 ? contribNow / afterTaxIncomeNow : 0;

  // ---- gutter "mix" breakdowns beside the Income / Expenses tables (today's $) ---
  const employerMatchNow = s.income.gross_salary * s.income.employer_match_pct
    + (spouse ? spouse.gross_salary * spouse.employer_match_pct : 0);
  // The income mix is only worth showing once there's more than one source to
  // compare — salary alone (plus a sliver of match) is a pointless two-bar chart.
  const hasSideIncome = bonusNow > 0 || partnerPay > 0 || (s.income_streams ?? [])
    .some((i) => activeNow(i.start_age, i.end_age) && i.annual > 0);
  const incomeMix = [
    { label: "Primary Salary", value: s.income.gross_salary, color: "#58a6ff" },
    ...(bonusNow > 0 ? [{ label: "Bonus", value: bonusNow, color: "#58a6ff" }] : []),
    ...(partnerPay > 0 ? [{ label: "Partner's Pay", value: partnerPay, color: "#58a6ff" }] : []),
    ...activeIncomeStreams.map((i) => ({ label: i.name || "Side Income", value: i.annual, color: "#58a6ff" })),
    { label: "Employer Match", value: employerMatchNow, color: "#58a6ff" },
  ];
  // Spending-mix bars reflect spending ACTIVE AT THE CURRENT AGE, so a future-dated
  // stream (e.g. a mortgage that starts at 40) doesn't draw a bar that distorts today's
  // mix — it gets a "from age X" note instead. Sized/summed over the active subset.
  const activeExpenses = s.expense_streams.filter((e) => activeNow(e.start_age, e.end_age));
  const expTotal = activeExpenses.reduce((a, e) => a + e.annual, 0);
  const expEssential = activeExpenses.filter((e) => e.essential).reduce((a, e) => a + e.annual, 0);
  const expPreviewTotal = expenseTotalAt(s.expense_streams, previewAge);
  const expPreviewEssential = expenseEssentialAt(s.expense_streams, previewAge);
  const expPreviewDelta = expPreviewTotal - expTotal;
  const upcomingExpenses = s.expense_streams
    .filter((e) => e.annual > 0 && !activeNow(e.start_age, e.end_age)).length;
  const previewInactiveExpenses = s.expense_streams
    .filter((e) => e.annual > 0 && !expenseActiveAt(previewAge, e.start_age, e.end_age)).length;

  const hasLoans = (s.liabilities ?? []).some((l) => l.balance > 0) || (derivedHousing?.mortgage.loanToday ?? 0) > 0;
  const retIdx = result ? result.ages.findIndex((a) => a >= s.retirement_age) : -1;
  const totalSpendingMedianReal = result
    ? result.expenses_median_real.map((v, i) => v + (result.healthcare?.net_cost_real?.[i] ?? 0))
    : [];
  const medianRetSpend = result && retIdx >= 0
    ? median(totalSpendingMedianReal.slice(retIdx)) : 0;
  // What the chosen spending strategy actually funds in the first retirement year
  // (living + medical, median path) vs the plan's intended amount — the readout
  // that makes a portfolio-% strategy starving discretionary spending visible.
  const modeledRetSpend = result && retIdx >= 0 ? (totalSpendingMedianReal[retIdx] ?? 0) : 0;
  const activeAt = (age: number, start?: number | null, end?: number | null) =>
    (start ?? startAge) <= age && age <= (end ?? 999);
  const plannedAtRet =
    s.expense_streams.filter((e) => activeAt(s.retirement_age, e.start_age, e.end_age))
      .reduce((a, e) => a + e.annual, 0)
    + (s.medical_streams ?? []).filter((e) => activeAt(s.retirement_age, e.start_age, e.end_age))
      .reduce((a, e) => a + e.annual, 0)
    + (derivedHousing?.expenses ?? []).filter((e) => activeAt(s.retirement_age, e.startAge, e.endAge))
      .reduce((a, e) => a + e.annualToday, 0);
  const lifetimeRetSpend = result && retIdx >= 0
    ? totalSpendingMedianReal.slice(retIdx).reduce((a, b) => a + b, 0) : 0;
  const goGoShare = (() => {
    if (!result) return 0;
    const sp = totalSpendingMedianReal;
    const tot = sp.reduce((a, b) => a + b, 0);
    return tot > 0 ? sp.reduce((acc, v, i) => acc + (result.ages[i] <= 75 ? v : 0), 0) / tot : 0;
  })();

  return (
    <div className="stack">
      <SectionNav items={[
        { id: "cf-earn", label: retired ? "Income & Spending" : "Earning & Saving" },
        { id: "cf-headroom", label: "Headroom & Resilience" },
        { id: "cf-retire", label: "Spending In Retirement" },
      ]} />

      {/* ───────────── EARNING & SAVING ───────────── */}
      <Head id="cf-earn">{retired ? "Income & Spending" : "Earning & Saving"}</Head>
      <HeroRow>
        {!retired && <HeroStat label="Gross Income" value={`${fmtMoney(grossIncomeNow)}/yr`}
          sub={nActiveStreams > 0
            ? `salary + ${nActiveStreams} active stream${nActiveStreams > 1 ? "s" : ""}`
            : "primary salary"} />}
        <HeroStat tone="amber" label="Planned Spending" value={`${fmtMoney(plannedSpendNow)}/yr`}
          sub="before taxes and loan payments" />
        {!retired && <HeroStat tone="green" label="Savings Rate" value={result ? fmtPct(savingsRate, 0) : "—"}
          sub={result ? `${fmtMoney(contribNow)}/yr of ${fmtMoney(afterTaxIncomeNow)} take-home` : "computing…"}
          info="This year's modeled contributions (all destinations) as a share of after-tax (take-home) income — gross minus modeled income and payroll tax." />}
        {retired && <HeroStat tone="green" label="Income This Year" value={`${fmtMoney(retiredIncome)}/yr`}
          sub={result && result.ss_income_median_real[0] > 0 ? "Social Security and other streams" : "pensions, part-time work and other streams"} />}
        {retired && <HeroStat label="Drawn From Savings" value={fmtPct(drawRate)}
          sub={`${fmtMoney(drawNow)} of ${fmtMoney(savings)}, before tax`}
          info="Spending your income does not cover this year, as a share of everything you have invested. Around 4% is a common starting point for a 30-year retirement; a shorter one can support more." />}
      </HeroRow>

      <Section title="Income"
        info="Salary in today's dollars; the primary salary (and New Salary raises) always stops at retirement. Add other streams below for side income — including barista-FI gigs in early retirement.">
        {retired && <p className="hint">
          You are retired, so no salary is modeled. Add a pension, annuity, rent or part-time work below.
          Going back to work? Change your retirement age on Assumptions.
        </p>}
        {s.partner?.enabled && <p className="hint">
          Your partner's pay{partnerPay > 0 ? `, ${fmtMoney(partnerPay)} a year,` : ""} and Social Security are set on{" "}
          <button type="button" className="link-action" onClick={() => setTab("assumptions")}>Assumptions</button>.
        </p>}
        {!retired && <div className="fields">
          <Field label="Primary Gross Salary">
            <NumberInput value={s.income.gross_salary} step={1000}
              onChange={(v) => up({ income: { ...s.income, gross_salary: v } })} />
          </Field>
          <Field label="Annual Raise"
            info="Nominal — the raise number on your review letter (e.g. 3%); it's converted to real growth using your inflation assumption.">
            <PercentInput value={s.income.real_growth} step={0.25}
              onChange={(v) => up({ income: { ...s.income, real_growth: v, growth_mode: "nominal" } })} />
          </Field>
          <Field label="Annual Bonus"
            info="Typical yearly bonus in today's dollars, on top of base salary. It compounds at the same annual raise, stops at retirement, and counts as your own FICA/Social-Security wages. The employer match is computed on base salary only, so the bonus isn't matched.">
            <NumberInput value={s.income.bonus ?? 0} step={1000} min={0}
              onChange={(v) => up({ income: { ...s.income, bonus: v } })} />
          </Field>
          <Field label="Bonus Volatility"
            info="Year-to-year swing in the bonus (a standard deviation). 0 keeps it steady; higher makes some years pay more and some less around the typical amount, the variability base salary doesn't have.">
            <PercentInput value={s.income.bonus_vol ?? 0} step={5}
              onChange={(v) => up({ income: { ...s.income, bonus_vol: v } })} />
          </Field>
          <Field label="Employer Match"
            info="Percent of your salary your employer adds to your 401(k), on top of your own contributions.">
            <PercentInput value={s.income.employer_match_pct} step={0.5}
              onChange={(v) => up({ income: { ...s.income, employer_match_pct: v } })} />
          </Field>
        </div>}
        <div className="card-split">
          <div className="card-split-main grow">
        <div className="card-head" style={{ marginTop: 12 }}>
          <h3 style={{ fontSize: 13, margin: 0 }}>
            Other Income Streams
            <InfoTip text="Side income beyond the primary salary — consulting, rental, or a barista-FI gig in early retirement. No employer match; active over its age range; Volatility adds year-to-year variability the steady primary salary doesn't have." />
          </h3>
          <button className="ghost" onClick={() => up({ income_streams: [...(s.income_streams ?? []),
            { name: "Side Income", annual: 0, real_growth: 0, growth_mode: "nominal", vol: 0 }] })}>
            + Add Stream
          </button>
        </div>
        {(s.income_streams ?? []).length > 0 && (
          <table className="table fit">
            <thead><tr><th>Name</th><th>$ / Yr</th><th>Ages<InfoTip text={ageRangeTip} /></th><th>Raise / Yr</th><th>Volatility</th><th>SS Wages<InfoTip text="Check if this is your own FICA/self-employment-taxed income (a bonus, consulting, a side business) — it then pays payroll tax, counts toward your Social Security earnings record, and allows retirement contributions. Leave off for rental, dividends, pensions, or a spouse's wages." /></th><th /></tr></thead>
            <tbody>
              {(s.income_streams ?? []).map((inc, i) => (
                <tr key={i}>
                  <td className="namecell"><input value={inc.name}
                    onChange={(e) => upIncome(i, { name: e.target.value })} /></td>
                  <td><NumberInput value={inc.annual} step={1000}
                    onChange={(v) => upIncome(i, { annual: v })} /></td>
                  <td className="agecell">
                    <NumberInput value={inc.start_age ?? startAge} step={1}
                      onChange={(v) => upIncome(i, { start_age: v })} />
                    –
                    <NumberInput value={inc.end_age ?? s.profile.horizon_age} step={1}
                      onChange={(v) => upIncome(i, { end_age: v })} />
                  </td>
                  <td className="cpicell"><PercentInput value={inc.real_growth} step={0.25}
                    onChange={(v) => upIncome(i, { real_growth: v, growth_mode: "nominal" })} /></td>
                  <td className="cpicell"><PercentInput value={inc.vol} step={1}
                    onChange={(v) => upIncome(i, { vol: v })} /></td>
                  <td style={{ textAlign: "center" }}><input type="checkbox" checked={inc.ss_covered ?? false}
                    onChange={(e) => upIncome(i, { ss_covered: e.target.checked })} /></td>
                  <td><button className="ghost" onClick={() =>
                    up({ income_streams: (s.income_streams ?? []).filter((_, j) => j !== i) })}>✕</button></td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
          </div>
          {hasSideIncome && (
            <MixPanel title="Income Mix" items={incomeMix}
              footer={<>{fmtMoney(grossIncomeNow)}/yr gross · {fmtMoney(employerMatchNow)} employer match</>} />
          )}
        </div>
      </Section>

      <Section
        title="Expenses"
        info="Baseline living costs in today's dollars. Medical spending goes in its own section below; loan payments belong under Debt & Liabilities on the Accounts tab."
        actions={
          <span className="pair">
            <select className="expense-sort" value="" disabled={!canSortExpenses}
              title="Sort streams inside each section"
              onChange={(e) => {
                const kind = e.target.value;
                if (kind === "amount") sortExpensesByAmount();
                if (kind === "age") sortExpensesByAge();
                if (kind === "essential") sortExpensesByEssential();
              }}>
              <option value="">Sort...</option>
              <option value="amount">By Amount</option>
              <option value="age">By Age</option>
              <option value="essential">By Essential</option>
            </select>
            <button className="ghost" onClick={() =>
              up({ expense_sections: [...(s.expense_sections ?? []), newExpenseSection(s.expense_sections ?? [])] })}>
              + Section
            </button>
          </span>
        }>
        <div className="expense-toolbar">
          <Field label="Compare Age" info="Shows what this same expense plan totals at another age in the section headers and bottom summary. This is just a readout; it does not set section defaults.">
            <NumberInput value={previewAge} step={1} min={startAge} max={s.profile.horizon_age}
              onChange={(v) => setExpensePreviewAge(v)} />
          </Field>
        </div>
        <div className="expense-sections">
          {groupedExpenses.length > 0 ? groupedExpenses.map((group) => (
            <ExpenseGroupBlock key={group.id ?? "unsectioned"}
              group={group}
              sectionIndex={group.id ? (s.expense_sections ?? []).findIndex((section) => section.id === group.id) : -1}
              sectionCount={(s.expense_sections ?? []).length}
              startAge={startAge}
              horizonAge={s.profile.horizon_age}
              previewAge={previewAge}
              onSectionName={(id, name) => upExpenseSection(id, { name })}
              onSectionCollapsed={(id, collapsed) => upExpenseSection(id, { collapsed })}
              onSectionMove={(id, dir) => setScenario(moveExpenseSection(s, id, dir))}
              onSectionRemove={(id) => setScenario(removeExpenseSection(s, id))}
              onAddStream={addExpenseStream}
              onStreamPatch={upStream}
              onStreamMove={(id, dir) => setScenario(moveExpenseWithinSection(s, id, dir))}
              onStreamRemove={(id) => up({ expense_streams: s.expense_streams.filter((stream) => stream.id !== id) })}
            />
          )) : (
            <p className="hint">No expense streams yet. Add a stream or create a section to start organizing the plan.</p>
          )}
          {(derivedHousing?.expenses ?? []).length > 0 && (
            <div className="expense-section expense-section-derived">
              <div className="expense-section-head">
                <span className="expense-section-spacer" />
                <span className="expense-section-title">Housing Generated Costs</span>
                <span className="expense-section-summary">Edit these on the Housing tab</span>
              </div>
              <table className="table expense-table">
                <tbody>
                  {(derivedHousing?.expenses ?? []).map((e, i) => (
                    <tr key={`dh-${i}`} title="Generated from your Housing config — edit it on the Housing tab">
                      <td className="namecell">{e.name}</td>
                      <td style={{ color: "#8b949e" }}>{fmtMoney(e.annualToday)}</td>
                      <td style={{ color: "#8b949e" }}>{e.startAge}–{e.endAge}</td>
                      <td className="essential-col" style={{ color: "#8b949e" }}>Yes</td>
                      <td /><td /><td />
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
        {derivedHousing && derivedHousing.expenses.length > 0 && (
          <p className="hint">
            Property tax, insurance, and maintenance are added automatically from
            your <strong>Housing</strong> config — don't re-enter them here, or
            they'll double-count. Edit them on the Housing tab.
          </p>
        )}
        <div className="table-summary">
          Age {startAge}: {fmtMoney(expTotal)}/yr active
          {expTotal > 0 && ` · ${fmtPct(expEssential / expTotal, 0)} essential`}
          {upcomingExpenses > 0 && ` · ${upcomingExpenses} not active`}
          <br />
          Age {previewAge}: {fmtMoney(expPreviewTotal)}/yr active
          {expPreviewTotal > 0 && ` · ${fmtPct(expPreviewEssential / expPreviewTotal, 0)} essential`}
          {` · ${expPreviewDelta >= 0 ? "+" : ""}${fmtMoney(expPreviewDelta)}/yr vs age ${startAge}`}
          {previewInactiveExpenses > 0 && ` · ${previewInactiveExpenses} not active`}
        </div>
      </Section>

      <Section
        title="Life Events"
        info={A.events}
        actions={
          <span className="pair">
            <select value={addKind} onChange={(e) => setAddKind(e.target.value as DisplayKind)}>
              {KIND_ORDER.filter((k) => k !== "crash" && k !== "allocation").map((k) => (
                <option key={k} value={k}>{KIND_META[k].label}</option>
              ))}
            </select>
            <button onClick={() =>
              up({ events: [...s.events,
                newEventOf(addKind, Math.min(startAge + 5, s.profile.horizon_age), s)] })}>
              + Add Event
            </button>
          </span>
        }>
        <TimelineEditor
          axisMode={axisMode}
          birthYear={s.profile.birth_year}
          startYear={s.sim.start_year}
          horizonAge={s.profile.horizon_age}
          retirementAge={s.retirement_age}
          events={s.events}
          onRetirementAge={(age) => up({ retirement_age: age })}
          onEventAge={(index, age) => {
            const events = s.events.map((e, j) => (j === index ? { ...e, age, year: null } : e));
            up({ events });
          }}
          derivedMarkers={(derivedHousing?.events ?? []).map((e) => ({
            age: e.age, label: e.name, color: "#3fb950",
          }))}
        />
        {s.events.length > 0 ? (
          <div className="event-details">
            <div className="event-details-head">Event Details</div>
            <div className="event-list">
              {s.events.map((ev, i) => <EventRow key={i} ev={ev} index={i} />)}
            </div>
          </div>
        ) : (
          <p className="hint">No events yet. Add a house down payment, an inheritance, or a raise — then drag it along the timeline. Allocation glides live on the Accounts tab.</p>
        )}
      </Section>

      {/* Snapshot-driven, so the section only appears once a year has been recorded —
          no empty stub on a fresh plan. */}
      {snapshots.some((sn) => sn.spending && Object.values(sn.spending).some((v) => v > 0)) && (
        <Section title="Lifestyle Creep"
          info="Your recorded annual spending by category, converted to today's dollars using the assumed mean inflation, against the dashed line of what your plan budgets. Creep is the bars climbing past the line in real terms.">
          <SpendingActualsChart
            snapshots={snapshots}
            categories={categories}
            inflationMean={s.inflation.mean}
            planTotal={s.expense_streams
              .filter((e) => (e.start_age ?? 0) <= startAge && startAge <= (e.end_age ?? 999))
              .reduce((a, e) => a + e.annual, 0)}
          />
        </Section>
      )}

      {/* ───────────── HEADROOM & RESILIENCE ───────────── */}
      <Head id="cf-headroom">Headroom &amp; Resilience</Head>
      <div className="group-grid stretch headroom">
      {!retired && <Section title="Income Shock Stress Test" info={A.stressTest} className="span1"
        actions={
          <button className="ghost" onClick={() => runStress(shockAge, shockDur)} disabled={stressLoading}>
            {stressLoading ? "Computing…" : "Recompute"}
          </button>
        }>
        <div className="shock-body">
          <div className="fields shock-inputs">
            <Field label="Shock Starts At Age"
              info="The age your wages drop to zero. Most meaningful before your retirement age.">
              <NumberInput value={shockAge} step={1} min={startAge} max={s.retirement_age} onChange={setShockAge} />
            </Field>
            <Field label="Duration (Years)"
              info="How long wages stay at zero. Fractional is allowed — 0.5 ≈ six months, approximated by earning only the remaining fraction of the final partial year.">
              <NumberInput value={shockDur} step={0.25} min={0.25} max={20} onChange={setShockDur} />
            </Field>
          </div>
          {stress ? (
            <div className="shock-compare">
              <div className="shock-cell">
                <span className="stat-label">Baseline Success</span>
                <span className="stat-value">{fmtPct(stress.base_success)}</span>
                <span className="stat-sub">Retire At {s.retirement_age}</span>
              </div>
              <span className="shock-arrow" aria-hidden="true">→</span>
              <div className="shock-cell">
                <span className="stat-label">After Income Shock</span>
                <span className="stat-value">{fmtPct(stress.stressed_success)}</span>
                <span className="stat-sub">
                  {stress.delta >= 0 ? "+" : ""}{fmtPct(stress.delta)} vs baseline
                </span>
              </div>
              <div className="shock-cell shock-newage">
                <span className="stat-label">New Retirement Age</span>
                {stressEarliest ? (
                  <>
                    <span className="stat-value">{stressEarliest.stressed_earliest_age ?? "none ≤ 70"}</span>
                    <span className="stat-sub">baseline → shocked</span>
                  </>
                ) : (
                  <button className="ghost" onClick={runStressEarliest} disabled={stressEarliestLoading}
                    style={{ marginTop: 6, alignSelf: "flex-start" }}>
                    {stressEarliestLoading ? "Computing…" : "Compute"}
                  </button>
                )}
              </div>
            </div>
          ) : (
            <div className="tile-loading"><span className="spinner" />Computing…</div>
          )}
        </div>
      </Section>}

      <Section title="Max Sustainable Spending" info={A.maxSpendRetire} className="span1"
        actions={maxspend && (
          <button className="ghost" onClick={runMaxSpend} disabled={maxspendLoading}>
            {maxspendLoading ? "Computing…" : "Recompute"}
          </button>
        )}>
        {maxspend ? (
          <div className="stat-row">
            {!retired && <Stat label="Max Spend Now (While Working)"
              value={`${fmtMoney(maxspend.working_max_total_annual ?? maxspend.working_max_living_annual ?? maxspend.max_living_annual)}/yr`}
              sub={spendMultiple(maxspend.working_max_total_annual ?? maxspend.working_max_living_annual ?? maxspend.max_living_annual,
                maxspend.working_base_total_annual ?? maxspend.working_base_living_annual ?? maxspend.base_living_annual, hasLoans, maxspend.capped)}
              info={A.maxSpend} />}
            <Stat label={retired ? "Most You Can Spend And Meet Your Target" : "Max Sustainable Retirement Spend"}
              value={`${fmtMoney(maxspend.retirement_max_total_annual ?? maxspend.retirement_max_living_annual)}/yr`}
              sub={spendMultiple(maxspend.retirement_max_total_annual ?? maxspend.retirement_max_living_annual,
                maxspend.base_total_annual ?? maxspend.base_living_annual, hasLoans, maxspend.retirement_capped)}
              info={A.maxSpendRetire} />
          </div>
        ) : (
          <div className="tile-loading"><span className="spinner" />Computing…</div>
        )}
      </Section>
      </div>

      {/* ───────────── SPENDING IN RETIREMENT ───────────── */}
      <Head id="cf-retire">Spending In Retirement</Head>
      <HeroRow>
        <HeroStat label="Median Retirement Spend" value={result ? `${fmtMoney(medianRetSpend)}/yr` : "—"}
          sub={`typical annual spending, age ${Math.max(s.retirement_age, startAge)}+`} />
        <HeroStat tone="green" label="Spent In Active Years" value={result ? fmtPct(goGoShare, 0) : "—"}
          sub="share of lifetime spending through age 75"
          info="Bill-Perkins lens: how much of your modeled lifetime spending lands in the high-energy (active) years through 75 vs later." />
        <HeroStat tone="amber" label="Lifetime Retirement Spending" value={result ? fmtMoney(lifetimeRetSpend) : "—"}
          sub={`age ${Math.max(s.retirement_age, startAge)}–${s.profile.horizon_age}, today's $`} />
      </HeroRow>

      <Section title="Social Security" info={A.ss}>
        {(() => {
          const ss = s.social_security;
          const estimated = ss.benefit_mode === "estimated";
          const estMonthly = result?.ss_estimated_monthly_at_fra ?? 0;
          const pending = estimated && !result;
          // once benefits have started there is no claiming age left to choose
          const claimed = startAge >= ss.claiming_age;
          const baseMonthly = estimated ? estMonthly : ss.monthly_at_fra;
          return (
        <div className="ss-body">
          <div className="ss-mode">
            <button className={estimated ? "" : "active"}
              onClick={() => up({ social_security: { ...ss, benefit_mode: "manual" } })}>
              From ssa.gov Statement
            </button>
            <button className={estimated ? "active" : ""}
              onClick={() => up({ social_security: { ...ss, benefit_mode: "estimated" } })}>
              Estimate From My Income
            </button>
          </div>
          <div className="ss-cols">
          <div className="ss-controls">
            <div className="fields">
              {estimated ? (
                <>
                  <Field label="Started Working At Age"
                    info="First year you had Social-Security-covered wages. Years between here and your plan's start age are filled with the average beside it (unless a snapshot recorded that year).">
                    <NumberInput value={ss.work_start_age ?? 22} step={1} min={14} max={startAge}
                      onChange={(v) => up({ social_security: { ...ss, work_start_age: v } })} />
                  </Field>
                  <Field label="Avg Earnings Before Plan (Today's $)"
                    info="Your typical covered wages in those pre-plan years, in today's dollars. Recorded snapshot earnings override this for any year you've logged.">
                    <NumberInput value={ss.prior_avg_earnings ?? 0} step={5000} min={0}
                      onChange={(v) => up({ social_security: { ...ss, prior_avg_earnings: v } })} />
                  </Field>
                </>
              ) : (
                <Field label={claimed && ss.claiming_age === 67 ? "Your Monthly Benefit" : "Monthly Benefit At 67 (Today's $)"}
                  info={claimed && ss.claiming_age !== 67 ? `What the benefit would have been at 67. Claimed at ${ss.claiming_age}, it pays ${fmtMoney(baseMonthly * claimingShare(ss.claiming_age))} a month.` : undefined}>
                  <NumberInput value={ss.monthly_at_fra} step={100}
                    onChange={(v) => up({ social_security: { ...ss, monthly_at_fra: v } })} />
                </Field>
              )}
              <Field label="Claiming Age (62–70)">
                <NumberInput value={ss.claiming_age} step={1} min={62} max={70}
                  onChange={(v) => up({ social_security: { ...ss, claiming_age: v } })} />
              </Field>
              <Field label="Haircut (Trust-Fund Scenario)">
                <select value={String(ss.haircut)}
                  onChange={(e) => up({ social_security: { ...ss, haircut: parseFloat(e.target.value) } })}>
                  <option value="1">100% Of Projected</option>
                  <option value="0.75">75%</option>
                  <option value="0.5">50%</option>
                  <option value="0.25">25%</option>
                  <option value="0">0% (None)</option>
                </select>
              </Field>
            </div>
            {estimated ? (
              <div className="ss-estimate-row">
                <Field label="Estimated Monthly At 67 (Today's $)"
                  info="Your gross scheduled benefit at full retirement age (67), before claiming-age adjustment or haircut. Derived from your 35 highest earning years (covered wages, capped at the Social Security max each year), including the $0 years after you retire.">
                  <div className="readout">{result ? fmtMoney(estMonthly) : "…"}</div>
                </Field>
                <p className="hint">
                  Your benefit averages your 35 highest earning years — including the $0
                  years after you retire, which an ssa.gov projection (it assumes you work
                  until 67) leaves out. That's why this runs lower. The table applies each
                  claiming-age factor and your selected haircut to this figure.
                </p>
              </div>
            ) : (
              !claimed && <p className="hint">
                Find your estimate at full retirement age on your ssa.gov statement. The
                table applies each claiming-age factor and your selected haircut to it.
              </p>
            )}
          </div>
          {!claimed && <table className="table fit ss-mini">
            <thead>
              <tr><th>Milestone</th><th>Claim At</th><th>Monthly</th><th>Annual</th><th>Vs Age 67</th><th>Lifetime To {s.profile.horizon_age}</th></tr>
            </thead>
            <tbody>
              {SS_KEY_CLAIM_AGES.map(({ age, factor, note }) => {
                // what you'd actually receive: FRA benefit × claiming factor × the
                // trust-fund haircut — matching the engine's ss_annual_real.
                const monthly = baseMonthly * factor * (ss.haircut ?? 1);
                const years = Math.max(0, s.profile.horizon_age - age);
                return (
                  <tr key={age}>
                    <td className="ss-note">{note}</td>
                    <td>{age}</td>
                    <td>{pending ? "…" : fmtMoney(monthly)}</td>
                    <td>{pending ? "…" : fmtMoney(monthly * 12)}</td>
                    <td className="ss-delta">{factor === 1 ? "—" : `${factor > 1 ? "+" : ""}${Math.round((factor - 1) * 100)}%`}</td>
                    <td>{pending ? "…" : fmtMoney(monthly * 12 * years)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>}
          </div>
        </div>
          );
        })()}
      </Section>

      <Section title="Spending Strategy" info={A.spendingStrategy}>
        <div className="card-split">
          <div className="card-split-main strategy-controls">
            <div className="fields">
              <Field label="Strategy"
                info="How much to spend each retirement year — separate from the Withdrawal Policy (on Accounts), which only chooses which account to tap.">
                <select value={ss.kind}
                  onChange={(e) => up({ spending_strategy: { ...ss, kind: e.target.value as any } })}>
                  <option value="constant_dollar">Steady Paycheck</option>
                  <option value="percent_portfolio">Percent Of Portfolio</option>
                </select>
              </Field>
              {ss.kind === "percent_portfolio" && (
                <Field label="Rate Basis"
                  info="Fixed % holds the same withdrawal rate every year. Variable % raises the rate with age via an annuity factor, deliberately drawing the balance toward zero by your horizon.">
                  <select value={ss.rate_mode}
                    onChange={(e) => up({ spending_strategy: { ...ss, rate_mode: e.target.value as any } })}>
                    <option value="fixed">Fixed %</option>
                    <option value="vpw">Variable %</option>
                  </select>
                </Field>
              )}
              {ss.kind === "percent_portfolio" && ss.rate_mode === "fixed" && (
                <Field label="Withdrawal Rate"
                  info="Share of your penalty-free accessible wealth spent each year. Before 59½ that excludes balances locked behind the early-withdrawal penalty.">
                  <PercentInput value={ss.rate} step={0.25}
                    onChange={(v) => up({ spending_strategy: { ...ss, rate: v } })} />
                </Field>
              )}
              {ss.kind === "percent_portfolio" && ss.rate_mode === "vpw" && (
                <Field label="Variable % Assumed Real Return"
                  info="The annuity payout factor's assumed real return. Higher pulls more spending into your early years.">
                  <PercentInput value={ss.vpw_real_return} step={0.25}
                    onChange={(v) => up({ spending_strategy: { ...ss, vpw_real_return: v } })} />
                </Field>
              )}
            </div>
            {ss.kind === "percent_portfolio" && (
              <div className="control-grid">
                <Field label="Floor &amp; Ceiling Bounds"
                  info="Clip discretionary spending between a floor and ceiling of your planned amount — guarantees a minimum lifestyle and caps the upside. Off = spend the raw percentage, however it swings.">
                  <input type="checkbox" checked={ss.bounded}
                    onChange={(e) => up({ spending_strategy: { ...ss, bounded: e.target.checked } })} />
                </Field>
                <Field label="Smoothing"
                  info="Endowment rule: blend this year's portfolio-driven target with last year's spend. 0% reacts fully to the market; higher damps the year-to-year swings.">
                  <PercentInput value={ss.smoothing} step={5}
                    onChange={(v) => up({ spending_strategy: { ...ss, smoothing: v } })} />
                </Field>
                {ss.bounded && (
                  <>
                    <Field label="Floor" info="Minimum spending as a % of planned discretionary.">
                      <PercentInput value={ss.floor_mult} step={5}
                        onChange={(v) => up({ spending_strategy: { ...ss, floor_mult: v } })} />
                    </Field>
                    <Field label="Ceiling" info="Maximum spending as a % of planned discretionary.">
                      <PercentInput value={ss.ceiling_mult} step={5}
                        onChange={(v) => up({ spending_strategy: { ...ss, ceiling_mult: v } })} />
                    </Field>
                  </>
                )}
              </div>
            )}
            {ss.kind === "constant_dollar" && (
              <div className="control-grid">
                <Field label="Guardrails Enabled" info={A.guardrails}>
                  <input type="checkbox" checked={s.guardrails.enabled}
                    onChange={(e) => up({ guardrails: { ...s.guardrails, enabled: e.target.checked } })} />
                </Field>
                <Field label="Guard Band" info="± around your initial withdrawal rate. Spending only flexes once the rate drifts outside this band.">
                  <PercentInput value={s.guardrails.band} step={5}
                    onChange={(v) => up({ guardrails: { ...s.guardrails, band: v } })} />
                </Field>
                <Field label="Cut Step" info="How much discretionary spending drops each time the rate runs hot.">
                  <PercentInput value={s.guardrails.cut} step={2.5}
                    onChange={(v) => up({ guardrails: { ...s.guardrails, cut: v } })} />
                </Field>
                <Field label="Restore Step" info="How much discretionary spending recovers each time markets give you room.">
                  <PercentInput value={s.guardrails.boost} step={2.5}
                    onChange={(v) => up({ guardrails: { ...s.guardrails, boost: v } })} />
                </Field>
                <Field label="Floor" info="Minimum spending as a % of planned discretionary — guardrails never cut below this.">
                  <PercentInput value={s.guardrails.floor_mult} step={5}
                    onChange={(v) => up({ guardrails: { ...s.guardrails, floor_mult: v } })} />
                </Field>
                <Field label="Ceiling" info="Maximum spending as a % of planned discretionary — guardrails never boost above this.">
                  <PercentInput value={s.guardrails.cap_mult} step={5}
                    onChange={(v) => up({ guardrails: { ...s.guardrails, cap_mult: v } })} />
                </Field>
              </div>
            )}
          </div>
          <div className="strategy-explain">
            <p className="hint">{ss.kind === "constant_dollar"
              ? "Spends your full plan every year. With guardrails on, discretionary spending trims when your withdrawal rate runs hot and restores when markets recover — bounded by the floor and ceiling."
              : `Spends ${ss.rate_mode === "vpw" ? "a percentage of your accessible wealth that rises with age" : "a fixed percentage of your accessible wealth"}, essentials first. It draws only on penalty-free money, so before 59½ it won't propose spending balances locked behind the early-withdrawal penalty.${ss.bounded ? " Bounds hold it between your floor and ceiling of plan." : " Unbounded, so the dollar amount can swing widely year to year."}${ss.rate_mode === "vpw" ? " The rising rate deliberately draws the balance toward zero by your horizon." : ""}${ss.smoothing > 0 ? " Smoothing damps the year-to-year swings." : ""}`}</p>
            {result && retIdx >= 0 && (() => {
              const pct = plannedAtRet > 0 ? Math.round((modeledRetSpend / plannedAtRet - 1) * 100) : null;
              const under = plannedAtRet > 0 && modeledRetSpend < plannedAtRet * 0.85;
              const liquidityBound = ss.kind === "percent_portfolio" && s.retirement_age < PENALTY_FREE_AGE && under;
              return (
                <p className="hint">
                  {retired ? "This year" : `First retirement year (age ${s.retirement_age})`}: <strong>{fmtMoney(modeledRetSpend)}/yr</strong> on the median path
                  {ss.kind === "percent_portfolio" && pct !== null && `, ${pct >= 0 ? "+" : ""}${pct}% vs your ${fmtMoney(plannedAtRet)} plan`}.
                  {under && (liquidityBound
                    ? " Raising the rate won't lift this — it's capped by how much penalty-free money you can reach before 59½, not by the rate. Hold more in taxable / Roth-basis accounts, retire later, or use Steady Paycheck."
                    : " Raise the rate or switch to Steady Paycheck to fund the full plan.")}
                </p>
              );
            })()}
            {result && ss.kind === "percent_portfolio" && s.retirement_age < PENALTY_FREE_AGE && (
              <p className="hint">
                The rate applies to your penalty-free <em>accessible</em> wealth, which is limited before 59½ — so during the bridge, spending is often capped by available liquidity rather than the rate. Changing the rate mainly moves spending after 59½, once your locked accounts open.
              </p>
            )}
            {result && (
              <div className="strategy-plot">
                <SpendingPreviewChart result={result} axisMode={axisMode}
                  retirementAge={s.retirement_age} birthYear={s.profile.birth_year} />
              </div>
            )}
          </div>
        </div>
      </Section>
    </div>
  );
}
