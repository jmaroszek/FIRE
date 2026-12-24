// The plans being compared, one to a row: the shape of each life, then what it comes to.

import React, { useEffect, useRef, useState } from "react";
import { useShallow } from "zustand/react/shallow";
import Icon from "../../components/Icon";
import { InfoTip, NameInput } from "../../components/ui";
import { fmtAbout, fmtChance, fmtShort } from "../../format";
import { startAge } from "../../stage";
import { useStore, type CompareSlot } from "../../store";
import { OPEN_ID, earliestLabel, leftOver, lifeInWords, retiredSpending, stretches } from "./derive";

const FIGURES: { label: string; info: string; show: (s: CompareSlot) => string }[] = [
  { label: "Success", info: "The share of futures in which the money lasts and the plan meets its goals.",
    show: (s) => fmtChance(s.result.success_rate) },
  { label: "Could retire", info: "The first retirement age that reaches the success you aim for.", show: earliestLabel },
  { label: "Spending", info: "A usual year in retirement, in today's dollars.", show: (s) => fmtAbout(retiredSpending(s)) },
  { label: "Left over", info: "Savings at the end of a typical future, in today's dollars.",
    show: (s) => fmtShort(Number(leftOver(s).toPrecision(3))) },
];

/** The ages every row shares, in steps of ten. */
function scaleOf(slots: CompareSlot[], axisMode: "age" | "year") {
  const shift = (s: CompareSlot) => (axisMode === "age" ? 0 : s.scenario.profile.birth_year);
  const from = Math.min(...slots.map((s) => startAge(s.scenario) + shift(s)));
  const to = Math.max(...slots.map((s) => s.scenario.profile.horizon_age + shift(s)));
  const place = (v: number) => `${((v - from) / Math.max(to - from, 1)) * 100}%`;
  const ticks: number[] = [];
  for (let v = Math.ceil(from / 10) * 10; v <= to; v += 10) ticks.push(v);
  return { place, ticks, shift };
}
type Scale = ReturnType<typeof scaleOf>;

function LifeLine({ slot, scale }: { slot: CompareSlot; scale: Scale }) {
  const s = slot.scenario;
  const shift = scale.shift(slot);
  const retires = s.retirement_age > startAge(s);
  return (
    <div className="life" role="img" aria-label={`${slot.name}: ${lifeInWords(s)}`} title={lifeInWords(s)}>
      {stretches(s).map(({ from, to, stage }) => (
        <span key={from} className={`life-part is-${stage}`}
          style={{ left: scale.place(from + shift), right: `calc(100% - ${scale.place(to + shift)})` }} />
      ))}
      {retires && <span className="life-age" style={{ left: scale.place(s.retirement_age + shift) }}>{s.retirement_age + shift}</span>}
    </div>
  );
}

/** Where a run without a note came from, such as "From Demo, Dec 24, 2026". */
const savedOn = (slot: CompareSlot) => {
  const from = slot.name === slot.source_scenario_name ? "Saved" : `From ${slot.source_scenario_name},`;
  const d = new Date(slot.created_at);
  return Number.isNaN(d.getTime()) ? `${from} earlier` : `${from} ${d.toLocaleDateString(undefined, { dateStyle: "medium" })}`;
};

function RowMenu({ slot, onEdit }: { slot: CompareSlot; onEdit: () => void }) {
  const { restore, deleteRun } = useStore(useShallow((s) => ({
    restore: s.restoreCompareRun, deleteRun: s.deleteCompareRun,
  })));
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => { if (!ref.current?.contains(e.target as Node)) setOpen(false); };
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") setOpen(false); };
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => { document.removeEventListener("mousedown", onDown); document.removeEventListener("keydown", onKey); };
  }, [open]);
  const pick = (act: () => void) => () => { setOpen(false); act(); };
  return (
    <span className="overflow" ref={ref}>
      <button className="ghost icon" aria-label={`More for ${slot.name}`} aria-expanded={open} onClick={() => setOpen(!open)}><Icon name="three-dots" /></button>
      {open && (
        <span className="overflow-menu">
          <button className="ghost" onClick={pick(onEdit)}>Rename or add a note</button>
          <button className="ghost" onClick={pick(() => {
            // it lands in the one plan without a name, over whatever is there
            if (confirm(`Open "${slot.name}"? It takes the place of your unsaved plan. Your named plans stay as they are.`)) void restore(slot.id);
          })}>Open as your plan</button>
          <button className="ghost danger" onClick={pick(() => {
            if (confirm(`Delete "${slot.name}"? This cannot be undone.`)) void deleteRun(slot.id);
          })}>Delete</button>
        </span>
      )}
    </span>
  );
}

function PlanRow({ slot, scale, openNote, updating, focus, onFocus, onHover }: {
  slot: CompareSlot; scale: Scale;
  /** What to say under the name of the open plan; null for the others. */
  openNote: string | null; updating: boolean; focus: string | null; onFocus: () => void; onHover: (over: boolean) => void;
}) {
  const { remove, update, refresh, schemaVersion, resultCacheVersion } = useStore(useShallow((s) => ({
    remove: s.deactivateCompareRun, update: s.updateCompareRun, refresh: s.refreshCompareRun,
    schemaVersion: s.schemaVersion, resultCacheVersion: s.resultCacheVersion,
  })));
  const [editing, setEditing] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const live = slot.id === OPEN_ID;
  const old = !live && (slot.scenario_schema_version !== schemaVersion || slot.result_cache_version !== resultCacheVersion);
  const note = slot.description.trim();
  return (
    <div role="row" className={`plan-row${focus === slot.id ? " is-focus" : ""}`}
      style={{ "--plan": slot.color } as React.CSSProperties}
      onMouseEnter={() => onHover(true)} onMouseLeave={() => onHover(false)}>
      <div role="cell" className="plan-id">
        {editing ? (
          <div className="plan-edit" onKeyDown={(e) => { if (e.key === "Escape") setEditing(false); }}>
            <NameInput autoFocus label="Name" value={slot.name} onChange={(name) => void update(slot.id, { name })} />
            <textarea rows={3} aria-label="Note" defaultValue={slot.description} placeholder="What are you trying out here?"
              onBlur={(e) => { if (e.target.value !== slot.description) void update(slot.id, { description: e.target.value }); }} />
            <button onClick={() => setEditing(false)}>Done</button>
          </div>
        ) : (
          <button type="button" className="plan-name" aria-pressed={focus === slot.id} onClick={onFocus}
            title={note || "Bring this plan forward in the charts"}>
            <strong>{slot.name}</strong>
            <small>{openNote ?? (note || savedOn(slot))}</small>
          </button>
        )}
        {old && <button className="link-action plan-old" disabled={refreshing}
          title="Saved by an older version of the app, so its results may not match the others"
          onClick={() => { setRefreshing(true); void refresh(slot.id).finally(() => setRefreshing(false)); }}>
          {refreshing ? "Updating…" : "Update old results"}</button>}
      </div>
      <div role="cell" className="plan-life"><LifeLine slot={slot} scale={scale} /></div>
      {FIGURES.map((f) => <div role="cell" key={f.label} className={`plan-figure${updating ? " is-updating" : ""}`}>{f.show(slot)}</div>)}
      <div role="cell" className="plan-actions">
        {!live && <>
          <RowMenu slot={slot} onEdit={() => setEditing(true)} />
          <button className="ghost icon" aria-label={`Take ${slot.name} out`} title="Take out of the comparison. You can add it back."
            onClick={() => void remove(slot.id)}><Icon name="x-lg" size={14} /></button>
        </>}
      </div>
    </div>
  );
}

export function PlanRows({ slots, openId, openNote, updating, focus, setFocus, setHover }: {
  slots: CompareSlot[];
  /** The row that is the open plan: its own, or the saved one it still matches. */
  openId: string | null; openNote: string; updating: boolean;
  focus: string | null; setFocus: (id: string | null) => void; setHover: (id: string | null) => void;
}) {
  const axisMode = useStore((s) => s.axisMode);
  const scale = scaleOf(slots, axisMode);
  const partial = slots.some((s) => stretches(s.scenario).some((p) => p.stage === "part"));
  return (
    <div className="plans" role="table" aria-label="Plans being compared">
      <div role="row" className="plan-row is-head">
        <div role="columnheader" className="plan-key">
          <span className="is-work">Working</span>
          {partial && <span className="is-part">Some paid work</span>}
          <span className="is-free">Free</span>
        </div>
        <div role="columnheader" className="plan-life" aria-label="Life, by age">
          <div className="life-ticks">{scale.ticks.map((v) => <span key={v} style={{ left: scale.place(v) }}>{v}</span>)}</div>
        </div>
        {FIGURES.map((f) => <div role="columnheader" key={f.label} className="plan-figure"><InfoTip text={f.info} />{f.label}</div>)}
        <div role="columnheader" className="plan-actions" aria-label="Actions" />
      </div>
      {slots.map((slot) => (
        <PlanRow key={slot.id} slot={slot} scale={scale} focus={focus} updating={updating && slot.id === OPEN_ID}
          openNote={slot.id === openId ? openNote : null}
          onFocus={() => setFocus(focus === slot.id ? null : slot.id)} onHover={(over) => setHover(over ? slot.id : null)} />
      ))}
    </div>
  );
}
