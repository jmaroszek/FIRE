import { useMemo, useRef, useState } from "react";
import { useShallow } from "zustand/react/shallow";
import { freedomKey, sweepKey } from "../analyses";
import Icon from "../components/Icon";
import { PageHead, Working } from "../components/ui";
import { useFresh } from "../components/useFresh";
import { planChanges } from "../planDiff";
import { samePlan, useStore, type CompareSlot } from "../store";
import { AddPlan } from "./compare/AddPlan";
import { Details } from "./compare/Details";
import { PlanRows } from "./compare/Plans";
import { Views } from "./compare/Views";
import { OPEN_COLOR, OPEN_ID } from "./compare/derive";
import { headline } from "./compare/insights";
import "../styles/compare.css";

/** The open plan as one more plan to compare, following every edit to it. */
function useOpenPlan(name: string, wanted: boolean): { slot: CompareSlot | null; updating: boolean } {
  const st = useStore(useShallow((s) => ({
    scenario: s.scenario, result: s.result, savedAs: s.savedAs,
    sweep: s.sweep, sweepDone: s.sweepComputedKey, runSweep: s.runSweep,
    freedom: s.freedom, freedomDone: s.freedomComputedKey, runFreedom: s.runFreedom,
    schema: s.schemaVersion, results: s.resultCacheVersion,
  })));
  const { scenario, result } = st;
  const ready = wanted && scenario != null && result != null;
  const sweep = useFresh(ready ? sweepKey(scenario) : null, st.sweepDone, st.sweep, st.runSweep);
  const freedom = useFresh(ready ? freedomKey(scenario) : null, st.freedomDone, st.freedom, st.runFreedom);
  const now = useMemo<CompareSlot | null>(() => (scenario && result ? {
    id: OPEN_ID, name, color: OPEN_COLOR, description: "", active: true, created_at: "", updated_at: "",
    sim_n_paths: scenario.sim.n_paths, seed: scenario.sim.seed, source_scenario_name: name,
    scenario_schema_version: st.schema, result_cache_version: st.results, scenario, result,
    sweep, sweepPending: !sweep, mcNumber: freedom?.fire_number_mc ?? null, mcPending: !freedom,
  } : null), [scenario, result, name, sweep, freedom, st.schema, st.results]);
  // while an edit is worked out, the last answer for this plan stays, dimmed
  const last = useRef<{ plan: string; slot: CompareSlot } | null>(null);
  if (now) last.current = { plan: st.savedAs, slot: now };
  const slot = now ?? (last.current?.plan === st.savedAs ? last.current.slot : null);
  return { slot: wanted ? slot : null, updating: now == null };
}

export default function Compare() {
  const { runs, scenario, savedAs } = useStore(useShallow((s) => ({
    runs: s.compare, scenario: s.scenario, savedAs: s.savedAs,
  })));
  const planName = savedAs || "Unsaved plan";
  // A saved copy of the open plan stands in for it until an edit sets the two apart.
  const twin = useMemo(() => (scenario ? runs.find((r) => samePlan(r.scenario, scenario)) ?? null : null), [runs, scenario]);
  const taken = runs.some((r) => r.name === planName);
  const { slot: open, updating } = useOpenPlan(taken ? `${planName} (now)` : planName, twin == null);
  const slots = useMemo(() => (open ? [open, ...runs] : runs), [open, runs]);
  const [adding, setAdding] = useState(false);
  const [pinned, setPinned] = useState<string | null>(null);
  const [hovered, setHovered] = useState<string | null>(null);
  // a focus on a plan that has left the comparison falls away
  const held = [hovered, pinned].find((id) => id != null && slots.some((s) => s.id === id)) ?? null;
  const focus = slots.length > 1 ? held : null;

  const openNote = useMemo(() => {
    const saved = runs.filter((r) => r.source_scenario_name === planName);
    const before = scenario && (saved.find((r) => r.name === planName) ?? saved[0]);
    const changes = before && !twin ? planChanges(before.scenario, scenario).slice(0, 2).join(", ") : "";
    return changes ? `Open now: ${changes}` : "Open now";
  }, [runs, scenario, planName, twin]);

  const lead = headline(slots);
  const alone = slots.length < 2;
  return (
    <div className="stack">
      <PageHead title="Compare" />
      {slots.length === 0 ? <section className="card"><Working /></section> : <>
        <section className="card compare-plans" aria-label="Plans">
          <p className="compare-lead">{lead ?? "Add a second plan to see what sets the two apart."}</p>
          <PlanRows slots={slots} openId={twin?.id ?? open?.id ?? null} openNote={openNote} updating={updating}
            focus={focus} setFocus={setPinned} setHover={setHovered} />
          {alone || adding
            ? <AddPlan planName={planName} kept={twin != null} onClose={alone ? null : () => setAdding(false)} />
            : <button className="ghost add" onClick={() => setAdding(true)}><Icon name="plus" />Add a plan</button>}
        </section>
        <Views slots={slots} focus={focus} />
        {!alone && <Details slots={slots} />}
      </>}
    </div>
  );
}
