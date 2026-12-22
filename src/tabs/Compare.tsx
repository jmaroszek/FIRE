import React, { useMemo, useState } from "react";
import { A } from "../assumptions";
import {
  CompareBridgeChart, CompareChart, CompareEndingDistChart, CompareSatisfactionChart,
  CompareSurvivalChart, CompareSweepChart, yearsToFiNum,
} from "../components/charts";
import { useShallow } from "zustand/react/shallow";
import { PageHead, Section, fmtAbout, fmtMoney, fmtPct, useView } from "../components/ui";
import { median } from "../math";
import { runName } from "../planDiff";
import { firstYearDraw, isRetired } from "../stage";
import { useStore, type CompareSlot } from "../store";
import type { SavedCompareRun } from "../types";

/** The age a scenario first clears the success threshold (start age + years-to-FI),
 *  as a display string. "…" while the sweep is pending, "—" with no sweep, "> 70"
 *  if no swept age through 70 clears. */
function fiAge(slot: CompareSlot): string {
  if (isRetired(slot.scenario)) return "Retired";
  if (slot.sweepPending) return "…";
  if (!slot.sweep) return "—";
  const yrs = yearsToFiNum(slot);
  if (yrs == null) return "> 70";
  const startAge = slot.scenario.sim.start_year - slot.scenario.profile.birth_year;
  return String(startAge + yrs);
}

/** A pinned-scenario chip: color swatch (matches its chart line), the name as a
 *  click-to-rename field, and a remove ✕. Clicking the chip toggles focus, which
 *  spotlights that scenario across every chart on the tab. */
function ScenarioChip({ slot, focused, onFocus, onNotes }: {
  slot: CompareSlot; focused: boolean; onFocus: () => void; onNotes: () => void;
}) {
  const { renameInCompare, removeFromCompare } = useStore(useShallow((s) => ({
    renameInCompare: s.renameInCompare, removeFromCompare: s.removeFromCompare,
  })));
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(slot.name);
  const commit = () => { void renameInCompare(slot.id, draft); setEditing(false); };
  return (
    <span className={`scenario-chip${focused ? " is-focused" : ""}`}
      title="Click to focus across all charts" onClick={() => !editing && onFocus()}
      style={focused ? { borderColor: slot.color, boxShadow: `0 0 0 1px ${slot.color} inset` } : undefined}>
      <span className="scenario-chip-dot" style={{ background: slot.color }} />
      {editing ? (
        <input autoFocus value={draft} className="scenario-chip-input"
          onClick={(e) => e.stopPropagation()}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => { if (e.key === "Enter") commit(); if (e.key === "Escape") { setDraft(slot.name); setEditing(false); } }}
          onBlur={commit} />
      ) : (
        <span className="scenario-chip-name" title="Double-click to rename"
          onDoubleClick={(e) => { e.stopPropagation(); setDraft(slot.name); setEditing(true); }}>{slot.name}</span>
      )}
      <button className="scenario-chip-x ghost" title="Remove from comparison"
        onClick={(e) => { e.stopPropagation(); void removeFromCompare(slot.id); }}>✕</button>
      <button className="scenario-chip-note ghost" title="Show description"
        onClick={(e) => { e.stopPropagation(); onNotes(); }}>Notes</button>
    </span>
  );
}

const preview = (text: string): string => {
  const trimmed = text.trim();
  return trimmed.length > 180 ? `${trimmed.slice(0, 180).trim()}...` : trimmed;
};

const fmtDate = (iso: string): string => {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? "Unknown date" : d.toLocaleString();
};

function RunNotesModal({ run, onClose }: { run: CompareSlot | SavedCompareRun; onClose: () => void }) {
  return (
    <div className="modal-scrim" role="dialog" aria-modal="true" aria-label="Run Description">
      <div className="modal-card run-notes-modal">
        <div className="modal-head">
          <h3>{run.name}</h3>
          <button className="ghost" onClick={onClose}>✕</button>
        </div>
        <div className="run-meta">
          <span>{fmtDate(run.created_at)}</span>
          <span>{run.sim_n_paths.toLocaleString()} futures</span>
          <span>Seed {run.seed}</span>
          {run.source_scenario_name && <span>{run.source_scenario_name}</span>}
        </div>
        <p className="run-description-full">{run.description.trim()}</p>
      </div>
    </div>
  );
}

const BRACKET_LABEL = (top: string, custom?: number) =>
  top === "custom" ? `Custom ${fmtMoney(custom ?? 0)}`
  : top === "std_deduction" ? "Std Deduction"
  : `${top}%`;

/** Roth-conversion strategy as a one-liner: the chosen dollar amount for a fixed
 *  ladder, the target bracket (its top marginal %) for a bracket-fill, else None. */
function rothLabel(cr: CompareSlot["scenario"]["conversion_rule"]): string {
  if (!cr || cr.kind === "none") return "None";
  if (cr.kind === "fixed") return `Fixed ${fmtMoney(cr.annual_amount)}`;
  return `Fill ${BRACKET_LABEL(cr.bracket_top, cr.custom_top)}`;
}

/** Spending strategy name + its defining parameter — guardrails on/off for a
 *  steady paycheck, the draw rate (and mode) for percent-of-portfolio. */
function spendDetailLabel(sc: CompareSlot["scenario"]): string {
  const ss = sc.spending_strategy;
  if (ss.kind === "constant_dollar") return `Guardrails ${sc.guardrails.enabled ? "On" : "Off"}`;
  return `${fmtPct(ss.rate, 1)} ${ss.rate_mode === "vpw" ? "Variable %" : "Fixed %"}${ss.bounded ? ", Bounded" : ""}`;
}

/** Planned non-essential (discretionary) spending active at an age, today's $.
 *  Mirrors the engine's active-stream predicate (success.annual_retirement_expenses). */
function discretionaryAt(sc: CompareSlot["scenario"], age: number): number {
  return (sc.expense_streams ?? []).reduce((a, s) =>
    a + (!s.essential
      && (s.start_age == null || s.start_age <= age)
      && (s.end_age == null || s.end_age >= age) ? s.annual : 0), 0);
}

/** Liquid withdrawal rate at retirement: early-retirement spending that benefits and
 *  part-time pay do not cover ÷ penalty-free
 *  (accessible) net worth at retirement. Shared by the summary table and the bridge
 *  table so both read the exact same number. */
function liquidWithdrawalRate(s: CompareSlot): number | null {
  const r = s.result, ages = r.ages ?? [];
  const idxAtAge = (age: number) => { const i = ages.findIndex((a) => a >= age); return i < 0 ? ages.length - 1 : i; };
  const retire = s.scenario.retirement_age;
  const retIdx = idxAtAge(retire);
  const at = idxAtAge(retire + 2);
  const retSpend = Math.max(0, (r.expenses_median_real?.[at] ?? 0)
    - (r.ss_income_median_real?.[at] ?? 0) - (r.wages_median_real?.[at] ?? 0));
  const accFan = r.accessibility_fan?.p50 ?? [];
  const accAtRet = accFan[retIdx + 1] ?? accFan[retIdx] ?? 0;
  return accAtRet > 0 ? retSpend / accAtRet : null;
}

/** Per-scenario summary metrics, derived from the pinned scenario + its result.
 *  Numeric fields drive the inline ranking bars; display lives in the table specs. */
function derive(s: CompareSlot) {
  const r = s.result, sc = s.scenario;
  const ages = r.ages ?? [];
  const idxAtAge = (age: number) => { const i = ages.findIndex((a) => a >= age); return i < 0 ? ages.length - 1 : i; };
  const retire = sc.retirement_age;
  const workIdx = Math.max(0, idxAtAge(retire) - 1);
  const retSpendIdx = idxAtAge(retire + 2);
  const exp = r.expenses_median_real ?? [];
  const tax = r.taxes_median_real ?? [];
  // Gross income as the average over the working years of the realized wage
  // ladder (salary + bonus + secondary streams, raises and life-event regime
  // changes included), not just today's base pay. Falls back to base inputs if
  // the engine didn't surface a wage series.
  const wages = r.wages_median_real ?? [];
  let wageSum = 0, wageN = 0;
  for (let i = 0; i < ages.length; i++) if (ages[i] < retire) { wageSum += wages[i] ?? 0; wageN++; }
  const baseIncome = sc.income.gross_salary + (sc.income.bonus ?? 0)
    + (sc.income_streams ?? []).reduce((a, x) => a + (x.annual ?? 0), 0);
  const income = wageN > 0 ? wageSum / wageN : baseIncome;
  const workSpend = exp[workIdx] ?? 0;
  const workTax = tax[workIdx] ?? 0;
  // Wage in the same (final working) year as the spend/tax above, so the savings
  // rate is an internally consistent snapshot rather than a mix of time points.
  const workWage = wages[workIdx] ?? baseIncome;
  const retSpend = exp[retSpendIdx] ?? 0;
  const workAge = ages[workIdx] ?? retire - 1;
  const retAge = ages[retSpendIdx] ?? retire + 2;
  const discWork = discretionaryAt(sc, workAge);
  const discRet = discretionaryAt(sc, retAge);
  const al = sc.allocation, mk = sc.market;
  const cagr = al.stocks * mk.stocks.real_cagr + al.bonds * mk.bonds.real_cagr + al.cash * mk.cash.real_cagr;
  const totalExp = exp.reduce((a, b) => a + b, 0);
  const activeShare = totalExp > 0
    ? exp.reduce((a, v, i) => a + (ages[i] <= 75 ? v : 0), 0) / totalExp : null;
  const rmd = r.rmds_median_real ?? [];
  let rmdSum = 0, spendSum = 0;
  for (let i = 0; i < ages.length; i++) if (ages[i] >= 75) { rmdSum += rmd[i] ?? 0; spendSum += exp[i] ?? 0; }
  const p50 = r.fan?.real?.p50 ?? [];
  // Social Security monthly benefit at FRA — the estimated PIA when the plan
  // derives it from covered earnings, otherwise the manual ssa.gov figure.
  const ssMonthly = sc.social_security.benefit_mode === "estimated"
    ? (r.ss_estimated_monthly_at_fra || sc.social_security.monthly_at_fra)
    : sc.social_security.monthly_at_fra;
  // Lifetime net healthcare cost (real $): ACA premium after subsidy + IRMAA
  // surcharges, summed over the per-year medians. null when neither is modeled
  // (out-of-pocket medical lives in the expense/medical streams, not here).
  const hc = r.healthcare?.net_cost_real;
  const healthcareCost = hc?.length ? hc.reduce((a, b) => a + (b ?? 0), 0) : null;
  return {
    // headline (folded in from the old pinned-scenarios table)
    mcNumber: s.mcNumber, mcPending: s.mcPending,
    successRate: r.success_rate,
    successThreshold: sc.sim.success_threshold,
    retireAge: retire,
    couple: sc.partner?.enabled ?? false,
    fiAge: fiAge(s),
    medianEnd: p50.length ? p50[p50.length - 1] : 0,
    medianShortfall: r.failure_magnitude?.median_total_shortfall_real ?? null,
    bridgeHolds: r.bridge?.has_bridge ? 1 - (r.bridge.bridge_break_rate ?? 0) : null,
    lifetimeTaxMed: r.lifetime_tax?.median_real ?? null,
    income, workSpend, retSpend, discWork, discRet, healthcareCost,
    ssLabel: ssMonthly > 0 ? `${fmtMoney(ssMonthly * 12)}/yr` : "—",
    secondaryStreams: (sc.income_streams ?? []).length,
    incomeChanges: (sc.events ?? []).filter((e) => e.kind === "regime_change"
      && (e.overrides?.gross_salary != null || e.overrides?.salary_real_growth != null)).length,
    savingsRate: workWage > workTax ? Math.max(0, 1 - workSpend / (workWage - workTax)) : null,
    activeShare,
    spendStrat: sc.spending_strategy.kind === "constant_dollar" ? "Follow The Plan" : "Percent Of Savings",
    spendDetail: spendDetailLabel(sc),
    equity: al.stocks,
    cagr,
    allocChanges: sc.allocation_schedule?.length ?? 0,
    roth: rothLabel(sc.conversion_rule),
    withdrawRate: firstYearDraw(sc, r).rate,
    withdrawRateLiquid: liquidWithdrawalRate(s),
    maxDD: r.max_drawdown?.length ? median(r.max_drawdown) : null,
    effTax: r.lifetime_tax?.effective_rate ?? null,
    rmdRatio: spendSum > 0 ? rmdSum / spendSum : 0,
    yearsInCut: r.spending_distribution?.years_in_cut?.length ? median(r.spending_distribution.years_in_cut) : null,
    legacy: sc.sim.legacy_target,
  };
}
type Derived = ReturnType<typeof derive>;

interface Metric { label: string; show: (d: Derived) => string }
const SUMMARY_GROUPS: { title: string; metrics: Metric[] }[] = [
  { title: "Plan", metrics: [
    { label: "Planned Retirement Age", show: (d) => String(d.retireAge) },
    { label: "Filing", show: (d) => (d.couple ? "Married, Jointly" : "Single") },
    { label: "Success To Aim For", show: (d) => fmtPct(d.successThreshold, 0) },
    { label: "Leave Behind At Least", show: (d) => fmtMoney(d.legacy) },
  ] },
  { title: "Outcomes", metrics: [
    { label: "FIRE Number", show: (d) => d.mcNumber != null ? fmtAbout(d.mcNumber) : (d.mcPending ? "…" : "—") },
    { label: "Earliest Age That Works", show: (d) => d.fiAge },
    { label: "Success", show: (d) => fmtPct(d.successRate) },
    { label: "Money Lasts To 59½", show: (d) => d.bridgeHolds != null ? fmtPct(d.bridgeHolds, 0) : "—" },
    { label: "Typical Shortfall If It Fails", show: (d) => fmtAbout(d.medianShortfall) },
    { label: "Typical Worst Drop", show: (d) => fmtPct(d.maxDD, 0) },
    { label: "Left At The End", show: (d) => fmtAbout(d.medianEnd) },
  ] },
  { title: "Income", metrics: [
    { label: "Average Pay While Working", show: (d) => fmtAbout(d.income) },
    { label: "Income Changes", show: (d) => String(d.incomeChanges) },
    { label: "Other Income Sources", show: (d) => String(d.secondaryStreams) },
    { label: "Social Security At 67", show: (d) => d.ssLabel },
  ] },
  { title: "Spending", metrics: [
    { label: "Total While Working", show: (d) => fmtAbout(d.workSpend) },
    { label: "Extras While Working", show: (d) => fmtMoney(d.discWork) },
    { label: "Total In Retirement", show: (d) => fmtAbout(d.retSpend) },
    { label: "Extras In Retirement", show: (d) => fmtMoney(d.discRet) },
    { label: "Spending Rule", show: (d) => d.spendStrat },
    { label: "Rule Settings", show: (d) => d.spendDetail },
    { label: "Typical Years Spending Is Cut", show: (d) => d.yearsInCut != null ? d.yearsInCut.toFixed(0) : "—" },
    { label: "Lifetime Insurance And Surcharges", show: (d) => fmtAbout(d.healthcareCost) },
    { label: "Share Spent Through Age 75", show: (d) => fmtPct(d.activeShare, 0) },
  ] },
  { title: "Portfolio", metrics: [
    { label: "Savings Rate In Last Working Year", show: (d) => fmtPct(d.savingsRate, 0) },
    { label: "Share In Stocks", show: (d) => fmtPct(d.equity, 0) },
    { label: "Return After Inflation", show: (d) => fmtPct(d.cagr, 1) },
    { label: "Later Mix Changes", show: (d) => String(d.allocChanges) },
  ] },
  { title: "Withdrawals", metrics: [
    { label: "Roth Conversions", show: (d) => d.roth },
    { label: "First-Year Draw", show: (d) => fmtPct(d.withdrawRate, 1) },
    { label: "First Draw On Money You Can Reach", show: (d) => fmtPct(d.withdrawRateLiquid, 1) },
  ] },
  { title: "Taxes", metrics: [
    { label: "Average Effective Tax Rate", show: (d) => fmtPct(d.effTax, 1) },
    { label: "Lifetime Tax", show: (d) => fmtAbout(d.lifetimeTaxMed) },
    { label: "Required Withdrawals Against Spending After 75", show: (d) => fmtPct(d.rmdRatio, 0) },
  ] },
];

function SummaryTable({ slots, focusId }: { slots: CompareSlot[]; focusId: string | null }) {
  const derived = useMemo(() => new Map(slots.map((s) => [s.id, derive(s)])), [slots]);
  const [showAll, setShowAll] = useState(false);
  const differs = (metric: Metric) => new Set(slots.map((s) => metric.show(derived.get(s.id)!))).size > 1;
  const same = slots.length > 1 ? SUMMARY_GROUPS.flatMap((g) => g.metrics).filter((m) => !differs(m)).length : 0;
  const groups = same === 0 || showAll ? SUMMARY_GROUPS
    : SUMMARY_GROUPS.map((g) => ({ ...g, metrics: g.metrics.filter(differs) })).filter((g) => g.metrics.length > 0);
  return (
    <section className="card summary-scroll">
      {same > 0 && (
        <p className="hint">
          {showAll ? "Every line is shown." : `Only the lines that differ are shown. ${same} more are the same in every run.`}{" "}
          <button type="button" className="link-action" onClick={() => setShowAll(!showAll)}>
            {showAll ? "Show Only Differences" : "Show All"}
          </button>
        </p>
      )}
      <table className="table summary-table">
        <thead>
          <tr>
            <th />
            {slots.map((s) => (
              <th key={s.id} className={focusId && focusId !== s.id ? "is-dimmed" : ""}>
                <span className="scenario-chip-dot" style={{ background: s.color }} />{s.name}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {groups.map((g) => (
            <React.Fragment key={g.title}>
              <tr className="summary-group"><td colSpan={slots.length + 1}>{g.title}</td></tr>
              {g.metrics.map((metric) => (
                <tr key={metric.label}>
                  <td className="summary-label">{metric.label}</td>
                  {slots.map((s) => (
                    <td key={s.id} className={focusId && focusId !== s.id ? "is-dimmed" : ""}>
                      <span className="summary-val">{metric.show(derived.get(s.id)!)}</span>
                    </td>
                  ))}
                </tr>
              ))}
            </React.Fragment>
          ))}
        </tbody>
      </table>
    </section>
  );
}

function SavedRunLibrary() {
  const {
    runs, activate, deactivate, update, deleteRun, restore, schemaVersion, resultCacheVersion,
    planName, scenario, canSave, saveRun,
  } = useStore(useShallow((s) => ({
    runs: s.compareRuns,
    activate: s.activateCompareRun,
    deactivate: s.deactivateCompareRun,
    update: s.updateCompareRun,
    deleteRun: s.deleteCompareRun,
    restore: s.restoreCompareRun,
    schemaVersion: s.schemaVersion,
    resultCacheVersion: s.resultCacheVersion,
    planName: s.savedAs || s.scenario?.name || "Workspace",
    scenario: s.scenario,
    canSave: s.canSaveCurrentRun(),
    saveRun: s.saveCurrentRun,
  })));
  const [saving, setSaving] = useState(false);
  const comparing = useStore((st) => st.compare.length);
  const setTab = useStore((st) => st.setTab);
  const addCurrent = async () => {
    if (!scenario) return;
    setSaving(true);
    try {
      const last = runs.filter((r) => r.source_scenario_name === planName)
        .sort((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at))[0];
      const run = await saveRun(runName(planName, scenario, last?.scenario ?? null), "");
      if (run) await activate(run.id);
      if (run && comparing > 0) setTab("compare", "details");
    } finally {
      setSaving(false);
    }
  };
  const [editingId, setEditingId] = useState<string | null>(null);
  const [draftName, setDraftName] = useState("");
  const [draftDescription, setDraftDescription] = useState("");
  const sorted = useMemo(() => [...runs].sort((a, b) =>
    Date.parse(b.created_at) - Date.parse(a.created_at)), [runs]);

  const beginEdit = (run: SavedCompareRun) => {
    setEditingId(run.id);
    setDraftName(run.name);
    setDraftDescription(run.description);
  };
  const commitEdit = async (id: string) => {
    await update(id, { name: draftName, description: draftDescription });
    setEditingId(null);
  };

  return (
    <Section
      title="Saved Runs"
      info="A run keeps a plan and its results as they are now. Save Run, in the menu beside your plan's name, stores one without comparing it yet."
      actions={
        <button disabled={!canSave || saving} onClick={() => void addCurrent()}
          title="Freeze the open plan and its results, and add them to the comparison">
          {saving ? "Saving…" : `Add "${planName}"`}
        </button>
      }>
      {sorted.length === 0 ? (
        <p className="hint">
          Add the plan you have open, change something such as your retirement age, then add it again to see the two side by side.
        </p>
      ) : (
        <div className="saved-run-list">
          {sorted.map((run) => {
            const stale = run.scenario_schema_version !== schemaVersion
              || run.result_cache_version !== resultCacheVersion;
            const editing = editingId === run.id;
            return (
              <details className={`saved-run${run.active ? " is-active" : ""}`} key={run.id}>
                <summary>
                  <span className="scenario-chip-dot" style={{ background: run.color || "#8b949e" }} />
                  <span className="saved-run-main">
                    <span className="saved-run-title">
                      {run.name}
                      {stale && <span className="badge">From An Older Version</span>}
                    </span>
                    {run.description.trim() && <span className="saved-run-preview">{preview(run.description)}</span>}
                  </span>
                  <span className="saved-run-meta">
                    <strong>{fmtPct(run.result.success_rate)}</strong> success, retiring at {run.scenario.retirement_age}
                  </span>
                </summary>
                <div className="saved-run-body">
                  {editing ? (
                    <div className="saved-run-edit">
                      <label className="field">
                        <span className="field-label">Name</span>
                        <input value={draftName} onChange={(e) => setDraftName(e.target.value)} />
                      </label>
                      <label className="field">
                        <span className="field-label">Description</span>
                        <textarea rows={5} value={draftDescription}
                          onChange={(e) => setDraftDescription(e.target.value)} />
                      </label>
                      <div className="pair">
                        <button onClick={() => void commitEdit(run.id)}>Save</button>
                        <button className="ghost" onClick={() => setEditingId(null)}>Cancel</button>
                      </div>
                    </div>
                  ) : (
                    <>
                      <p className="run-description-full">{run.description.trim()}</p>
                      <div className="run-meta">
                        <span>Saved {fmtDate(run.created_at)}</span>
                        <span>Source {run.source_scenario_name || "Workspace"}</span>
                        <span>{run.sim_n_paths.toLocaleString()} futures, seed {run.seed}</span>
                      </div>
                      <div className="saved-run-actions">
                        <button onClick={() => void (run.active ? deactivate(run.id) : activate(run.id))}>
                          {run.active ? "Remove From Compare" : "Add To Compare"}
                        </button>
                        <button className="ghost" onClick={() => beginEdit(run)}>Edit Notes</button>
                        <button className="ghost" onClick={() => {
                          if (confirm(`Restore inputs from "${run.name}" into the Workspace?`)) void restore(run.id);
                        }}>Restore Inputs</button>
                        <button className="ghost" onClick={() => {
                          if (confirm(`Delete saved run "${run.name}"?`)) void deleteRun(run.id);
                        }}>Delete</button>
                      </div>
                    </>
                  )}
                </div>
              </details>
            );
          })}
        </div>
      )}
    </Section>
  );
}

type View = "runs" | "details" | "charts";

export default function Compare() {
  const compare = useStore((s) => s.compare);
  const [focusId, setFocusId] = useState<string | null>(null);
  const [notes, setNotes] = useState<CompareSlot | null>(null);
  const views: { id: View; label: string }[] = [
    { id: "runs", label: "Saved Runs" },
    ...(compare.length > 0 ? [{ id: "details" as const, label: "Side By Side" }, { id: "charts" as const, label: "Charts" }] : []),
  ];
  const view = useView("compare", views);
  // a focus on a run that has left the comparison falls away
  const focus = compare.some((c) => c.id === focusId) ? focusId : null;

  return (
    <div className="stack">
      <PageHead title="Compare" views={views} view={view} />
      {view !== "runs" && (
        <div className="scenario-chips">
          {compare.map((slot) => (
            <ScenarioChip key={slot.id} slot={slot} focused={focus === slot.id} onNotes={() => setNotes(slot)}
              onFocus={() => setFocusId((id) => (id === slot.id ? null : slot.id))} />
          ))}
        </div>
      )}
      {view === "runs" && <SavedRunLibrary />}
      {view === "details" && <SummaryTable slots={compare} focusId={focus} />}
      {view === "charts" && <Charts slots={compare} focus={focus} />}
      {notes && <RunNotesModal run={notes} onClose={() => setNotes(null)} />}
    </div>
  );
}

function Charts({ slots, focus }: { slots: CompareSlot[]; focus: string | null }) {
  const axisMode = useStore((s) => s.axisMode);
  const shared = { slots, axisMode, focusId: focus };
  return (
    <>
      <div className="columns">
        {slots.some((c) => c.sweep) && <Section title="Success At Each Retirement Age" info="Where a line crosses the target is the earliest age that works for that run."><CompareSweepChart {...shared} height={340} /></Section>}
        <Section title="Share Of Futures Still Funded" info={A.survival}><CompareSurvivalChart {...shared} height={340} /></Section>
        <Section title="Net Worth" info="The middle outcome of each run, in today's dollars."><CompareChart {...shared} height={340} /></Section>
        <Section title="What Is Left At The End"
          info="For any amount, the height of a line is the share of futures that end at or below it. A line further right is better throughout.">
          <CompareEndingDistChart slots={slots} focusId={focus} height={340} />
        </Section>
      </div>
      {slots.some((c) => c.result.bridge?.has_bridge) && <Section title="Before 59½" info={A.bridgeConfidence}>
        <BridgeTable slots={slots} focus={focus} />
        <CompareBridgeChart {...shared} />
      </Section>}
      <Section title="Spending While You Can Enjoy It" info={A.fulfillment}><CompareSatisfactionChart {...shared} /></Section>
    </>
  );
}

function BridgeTable({ slots, focus }: { slots: CompareSlot[]; focus: string | null }) {
  return (
    <div className="table-scroll"><table className="table fit is-figures">
      <thead><tr><th>Run</th><th>Lasts To 59½</th><th>Needed At First</th><th>Reachable At Retirement</th><th>First Draw On It</th></tr></thead>
      <tbody>
        {slots.map((slot) => {
          const b = slot.result.bridge;
          return (
            <tr key={slot.id} className={focus && focus !== slot.id ? "is-dimmed" : ""}>
              <td><span className="scenario-chip-dot" style={{ background: slot.color }} />{slot.name}</td>
              {b?.has_bridge ? <>
                <td>{fmtPct(1 - (b.bridge_break_rate ?? 0), 0)}</td><td>{fmtAbout(b.bridge_funding_total_real)}</td>
                <td>{fmtAbout(b.at_retirement?.accessible_real)} ({fmtPct(b.at_retirement?.pct_accessible ?? 0, 0)})</td>
                <td>{fmtPct(liquidWithdrawalRate(slot), 1)}</td>
              </> : <td colSpan={4} className="detail-word">{b ? "Retires after 59½" : "Save it again to see this"}</td>}
            </tr>
          );
        })}
      </tbody>
    </table></div>
  );
}
