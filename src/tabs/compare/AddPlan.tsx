// What can join the comparison: one change to the open plan, another plan, or a version kept earlier.

import { useMemo, useState } from "react";
import { useShallow } from "zustand/react/shallow";
import Icon from "../../components/Icon";
import { COMPARE_PALETTE } from "../../constants";
import { runName } from "../../planDiff";
import { isRetired, startAge } from "../../stage";
import { samePlan, useStore } from "../../store";
import { retireAt } from "../../timeline";
import type { Scenario } from "../../types";

/** Earlier copies shown before the rest are asked for. */
const SHOWN = 6;

const dayOf = (iso: string) => {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? "" : `, ${d.toLocaleDateString(undefined, { month: "short", day: "numeric" })}`;
};

interface WhatIf { label: string; name: string; plan: Scenario }

const spend = (s: Scenario, share: number): Scenario => ({
  ...s, expense_streams: s.expense_streams.map((x) => ({ ...x, annual: Math.round(x.annual * share) })),
});

/** Single changes worth seeing next to almost any plan. */
export function whatIfs(s: Scenario): WhatIf[] {
  const age = s.retirement_age;
  const out: WhatIf[] = [];
  if (!isRetired(s)) {
    if (age - 2 > startAge(s)) out.push({ label: "Retire 2 years sooner", name: `Retire at ${age - 2}`, plan: retireAt(s, age - 2) });
    if (age + 2 < s.profile.horizon_age) out.push({ label: "Retire 2 years later", name: `Retire at ${age + 2}`, plan: retireAt(s, age + 2) });
  }
  if (s.expense_streams.some((x) => x.annual > 0)) {
    out.push({ label: "Spend 10% less", name: "Spend 10% less", plan: spend(s, 0.9) });
    out.push({ label: "Spend 10% more", name: "Spend 10% more", plan: spend(s, 1.1) });
  }
  return out;
}

export function AddPlan({ planName, kept, onClose }: {
  planName: string;
  /** The open plan already has a saved copy in the comparison. */
  kept: boolean;
  onClose: (() => void) | null;
}) {
  const st = useStore(useShallow((s) => ({
    scenario: s.scenario, savedAs: s.savedAs, plans: s.savedScenarios, runs: s.compareRuns, canSave: s.canSaveCurrentRun(),
    saveRun: s.saveCurrentRun, add: s.addToCompare, addPlan: s.addPlanToCompare, activate: s.activateCompareRun, deleteRun: s.deleteCompareRun,
  })));
  const [busy, setBusy] = useState<string | null>(null);
  const [said, setSaid] = useState<string | null>(null);
  const [all, setAll] = useState(false);
  const { scenario, runs } = st;
  // one that is already in the comparison would add nothing
  const ideas = useMemo(() => (scenario ? whatIfs(scenario).filter((w) =>
    !runs.some((r) => r.active && samePlan(r.scenario, w.plan))) : []), [scenario, runs]);
  if (!scenario) return null;
  const full = st.runs.filter((r) => r.active).length >= COMPARE_PALETTE.length;
  const run = (id: string, act: () => Promise<unknown>) => async () => {
    setBusy(id);
    setSaid(null);
    try { await act(); } finally { setBusy(null); }
  };
  const option = (id: string, label: string, act: () => Promise<unknown>, title?: string) => (
    <button key={id} type="button" disabled={full || busy !== null} title={title} onClick={() => void run(id, act)()}>
      {busy === id ? "Adding…" : label}
    </button>
  );
  const keepCopy = async () => {
    const last = st.runs.filter((r) => r.source_scenario_name === planName)
      .sort((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at))[0];
    const saved = await st.saveRun(runName(planName, scenario, last?.scenario ?? null), "");
    if (saved) await st.activate(saved.id);
  };
  const others = st.plans.filter((p) => p !== st.savedAs);
  const earlier = st.runs.filter((r) => !r.active).sort((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at));
  return (
    <div className="add-plan">
      {onClose && <button className="ghost icon add-close" aria-label="Close" onClick={onClose}><Icon name="x-lg" size={14} /></button>}
      {said && <p className="hint" role="status">{said}</p>}
      {full && <p className="hint">Take a plan out to make room for another.</p>}
      {ideas.length > 0 && <div className="add-group">
        <h4>What if you…</h4>
        <div>{ideas.map((w) => option(w.label, w.label, () => st.add(w.plan, w.name, planName), `${planName} with this one change. Your plan stays as it is.`))}</div>
      </div>}
      {others.length > 0 && <div className="add-group">
        <h4>Your other plans</h4>
        <div>{others.map((p) => option(`plan:${p}`, p, async () => { if (!await st.addPlan(p)) setSaid(`${p} is already here.`); }))}</div>
      </div>}
      {!kept && <div className="add-group">
        <h4>Before you change it</h4>
        <div><button type="button" disabled={full || busy !== null || !st.canSave} onClick={() => void run("copy", keepCopy)()}
          title="Keeps the open plan and its results as they are now, so you can see what your next edits do">
          {busy === "copy" ? "Adding…" : `Keep a copy of ${planName}`}</button></div>
      </div>}
      {earlier.length > 0 && <div className="add-group">
        <h4>Kept earlier</h4>
        <div>{earlier.slice(0, all ? undefined : SHOWN).map((r) => (
          <span key={r.id} className="add-kept">
            {option(r.id, `${r.name}${dayOf(r.created_at)}`, () => st.activate(r.id), r.description.trim() || undefined)}
            <button type="button" className="ghost icon danger" aria-label={`Delete ${r.name}`} title="Delete"
              onClick={() => { if (confirm(`Delete "${r.name}"? This cannot be undone.`)) void st.deleteRun(r.id); }}><Icon name="trash" size={14} /></button>
          </span>
        ))}
        {!all && earlier.length > SHOWN && <button type="button" className="ghost" onClick={() => setAll(true)}>{`Show ${earlier.length - SHOWN} more`}</button>}</div>
      </div>}
    </div>
  );
}
