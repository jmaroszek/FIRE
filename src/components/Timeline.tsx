// The life timeline: rows on one shared scale of ages, with bars, points and phases that
// are dragged to change when things happen.

import React, { createContext, useContext, useRef, useState } from "react";
import type { Life, Phase, Ranged } from "../timeline";
import { NumberInput } from "./ui";
import "../styles/timeline.css";

export interface Scale extends Life {
  phases: Phase[];
  /** How an age is written on the axis: the age itself, or the calendar year. */
  label: (age: number) => string;
}

const ScaleContext = createContext<Scale & { wholeLines?: boolean } | null>(null);
export const useScale = () => useContext(ScaleContext)!;

/** Percent across the track of the start of a year of life. */
const at = (scale: Life, age: number) => ((age - scale.now) / (scale.horizon + 1 - scale.now)) * 100;

/** The start of the year nearest to the pointer. */
function ageAt(track: Element, clientX: number, scale: Life): number {
  const box = track.getBoundingClientRect();
  const age = scale.now + ((clientX - box.left) / box.width) * (scale.horizon + 1 - scale.now);
  return Math.round(Math.min(Math.max(age, scale.now), scale.horizon + 1));
}

const CLICK_SLACK = 4;

/** Follow the pointer from a press on the element until release. `onMove` gets the age
 *  under the pointer. A press that never moves is a click. */
function useDrag(onMove: (age: number, grabbedAt: number) => void, onDone: (moved: boolean) => void) {
  const scale = useScale();
  const grab = useRef<{ x: number; age: number; moved: boolean } | null>(null);
  return {
    onPointerDown: (e: React.PointerEvent) => {
      if (e.button !== 0) return;
      e.stopPropagation();
      e.currentTarget.setPointerCapture(e.pointerId);
      const track = e.currentTarget.closest("[data-track]")!;
      grab.current = { x: e.clientX, age: ageAt(track, e.clientX, scale), moved: false };
    },
    onPointerMove: (e: React.PointerEvent) => {
      const g = grab.current;
      if (!g || (!g.moved && Math.abs(e.clientX - g.x) < CLICK_SLACK)) return;
      g.moved = true;
      onMove(ageAt(e.currentTarget.closest("[data-track]")!, e.clientX, scale), g.age);
    },
    onPointerUp: () => {
      const moved = grab.current?.moved ?? false;
      if (grab.current) onDone(moved);
      grab.current = null;
    },
    onPointerCancel: () => {
      if (grab.current) onDone(grab.current.moved);
      grab.current = null;
    },
  };
}

/** The lines where phases begin. */
function PhaseLines() {
  const scale = useScale();
  return <>{scale.phases.slice(1).map((p) => (
    <span key={p.start} className={`tl-line is-${p.kind}`} style={{ left: `${at(scale, p.start)}%` }} />
  ))}</>;
}

export function Timeline({ scale, children, className, wholeLines, onEscape }: {
  scale: Scale; children: React.ReactNode; className?: string; onEscape?: () => void;
  /** Draw the lines between phases once, behind every row, and not row by row. */
  wholeLines?: boolean;
}) {
  return (
    <ScaleContext.Provider value={wholeLines ? { ...scale, wholeLines } : scale}>
      <div className={["timeline", className ?? ""].join(" ").trim()}
        onKeyDown={(e) => { if (e.key === "Escape") onEscape?.(); }}>
        {wholeLines && <div className="tl-lines" aria-hidden="true"><PhaseLines /></div>}
        {children}
      </div>
    </ScaleContext.Provider>
  );
}

/** One row: what it is, its amount, and a track for bars and points. */
export function Row(props: {
  name: React.ReactNode; amount?: React.ReactNode; children?: React.ReactNode;
  detail?: React.ReactNode; className?: string; open?: boolean;
  /** Has a background of its own, so the lines behind the timeline do not show through. */
  covers?: boolean;
}) {
  const scale = useScale();
  return (
    <div className={["tl-item", props.open ? "is-open" : "", props.className ?? ""].join(" ").trim()}>
      <div className="tl-row">
        <div className="tl-name">{props.name}</div>
        <div className="tl-amount">{props.amount}</div>
        <div className="tl-track" data-track>
          {(!scale.wholeLines || props.open || props.covers) && <PhaseLines />}
          {props.children}
        </div>
      </div>
      {props.open && props.detail && <div className="tl-detail">{props.detail}</div>}
    </div>
  );
}

/** Types an age, or the calendar year when that is what the axis shows. */
function AgeInput(props: { age: number; min: number; max: number; label: string; onChange: (age: number) => void }) {
  const scale = useScale();
  const shift = Number(scale.label(0));
  return (
    <NumberInput className={shift ? "is-year" : "is-age"} lazy autoFocus ungrouped value={props.age + shift} step={1}
      min={props.min + shift} max={props.max + shift} label={props.label} onChange={(v) => props.onChange(Math.round(v) - shift)} />
  );
}

/** An age beside a bar or a point. Pressing it types another one. */
function EdgeAge(props: { side: "start" | "end"; age: number; min: number; max: number; label: string; onChange?: (age: number) => void }) {
  const scale = useScale();
  const [typing, setTyping] = useState(false);
  const className = `tl-edge is-${props.side}`;
  if (!props.onChange) return <span className={className}>{scale.label(props.age)}</span>;
  return typing
    ? <span className={`${className} is-typing`} onPointerDown={(e) => e.stopPropagation()} onBlur={() => setTyping(false)}>
        <AgeInput age={props.age} min={props.min} max={props.max} label={props.label} onChange={props.onChange} /></span>
    : <button type="button" className={className} aria-label={`${props.label}: ${scale.label(props.age)}. Change it`} title="Press to type another"
        onPointerDown={(e) => e.stopPropagation()} onClick={() => setTyping(true)}>{scale.label(props.age)}</button>;
}

/** A bar over a range of ages. Drag an end to change it, or the middle to move it all. */
export function Bar(props: {
  start: number; end: number; color: string; label?: string; title: string;
  /** Makes the label an amount that can be typed over. */
  amount?: { value: number; step: number; label: string; onChange: (v: number) => void };
  soft?: boolean; selected?: boolean;
  /** Another bar touches this end, so there is no room for its age. */
  joined?: { start?: boolean; end?: boolean };
  /** `age` is the first year of the bar, or its last, for the end that moved. */
  onDrag?: (edge: "start" | "end", age: number) => void;
  /** Only this end can be dragged. */
  only?: "start" | "end";
  /** Move the whole bar so that it starts at `age`. */
  onMove?: (age: number) => void;
  onDone?: () => void;
  onClick?: () => void;
}) {
  const scale = useScale();
  const [dragging, setDragging] = useState<"start" | "end" | "all" | null>(null);
  const [typing, setTyping] = useState(false);
  const from = useRef(props.start);
  const finish = (moved: boolean) => {
    setDragging(null);
    if (moved) props.onDone?.(); else props.onClick?.();
  };
  const start = useDrag((age) => { setDragging("start"); props.onDrag?.("start", age); }, finish);
  const end = useDrag((age) => { setDragging("end"); props.onDrag?.("end", age - 1); }, finish);
  const all = useDrag((age, grabbed) => {
    if (!props.onMove) return;
    if (dragging !== "all") { from.current = props.start; setDragging("all"); }
    props.onMove(from.current + age - grabbed);
  }, finish);
  const last = Math.min(props.end, scale.horizon);
  const first = Math.max(props.start, scale.now);
  if (last < first) return null;
  const left = at(scale, first);
  const years = `${scale.label(first)}–${scale.label(last)}`;
  // An age is written only where no line or edge of the timeline already says it.
  const marked = (age: number) => age <= scale.now || age > scale.horizon || scale.phases.some((p) => p.start === age);
  // Percent of the track that an age needs: less than this and it would run over the edge.
  const room = scale.label(first).length * 1.9;
  const typed = (edge: "start" | "end") => {
    if (props.onDrag && (!props.only || props.only === edge)) return (age: number) => { props.onDrag!(edge, age); props.onDone?.(); };
    return edge === "start" && props.onMove ? (age: number) => { props.onMove!(age); props.onDone?.(); } : undefined;
  };
  return (
    <span className={["tl-bar", props.soft ? "is-soft" : "", props.selected ? "is-selected" : "",
      props.onDrag ? "is-live" : "", props.onMove ? "is-movable" : "", dragging ? "is-dragging" : ""].join(" ").trim()}
      style={{ left: `${left}%`, width: `${at(scale, last + 1) - left}%`, "--bar": props.color } as React.CSSProperties}
      title={dragging ? undefined : `${props.title}, ${years}`} {...all}>
      {props.onDrag && props.only !== "end" && <span className="tl-grip is-start" {...start} />}
      {typing && props.amount
        ? <span className="tl-bar-type" onPointerDown={(e) => e.stopPropagation()} onBlur={() => setTyping(false)}>
            <NumberInput money lazy autoFocus value={props.amount.value} step={props.amount.step} min={0} label={props.amount.label} onChange={props.amount.onChange} /></span>
        : props.amount && props.label
          ? <button type="button" className="tl-bar-label is-amount" aria-label={`Change ${props.amount.label}`} title="Press to type an amount"
              onPointerDown={(e) => e.stopPropagation()} onClick={() => setTyping(true)}>{props.label}</button>
          : props.label && <span className="tl-bar-label">{props.label}</span>}
      {props.onDrag && props.only !== "start" && <span className="tl-grip is-end" {...end} />}
      {!dragging && !props.joined?.start && !marked(first) && left > room && (
        <EdgeAge side="start" age={first} min={scale.now} max={last} label={`${props.title}, first age`} onChange={typed("start")} />)}
      {!dragging && !props.joined?.end && !marked(last + 1) && at(scale, last + 1) < 100 - room && (
        <EdgeAge side="end" age={last} min={first} max={scale.horizon} label={`${props.title}, last age`} onChange={typed("end")} />)}
      {dragging && <span className={`tl-tip is-${dragging}`}>{
        dragging === "start" ? `From ${scale.label(first)}${first === scale.retire ? ", at retirement" : ""}`
        : dragging === "end" ? `To ${scale.label(last)}${last === scale.retire - 1 ? ", until retirement" : last === scale.horizon ? ", for life" : ""}`
        : years}</span>}
    </span>
  );
}

/** Something that happens at one age. */
export function Point(props: {
  age: number; color: string; title: string; faint?: boolean;
  onMove?: (age: number) => void; onDone?: () => void; onClick?: () => void;
}) {
  const scale = useScale();
  const [dragging, setDragging] = useState(false);
  const drag = useDrag((age) => { setDragging(true); props.onMove?.(Math.min(age, scale.horizon)); }, (moved) => {
    setDragging(false);
    if (moved) props.onDone?.(); else props.onClick?.();
  });
  if (props.age < scale.now || props.age > scale.horizon) return null;
  const live = props.onMove && !props.faint;
  const near = at(scale, props.age) > 92;
  return (
    <span className={["tl-point", props.faint ? "is-faint" : "", live ? "is-live" : "", near ? "is-near-end" : ""].join(" ").trim()}
      style={{ left: `${at(scale, props.age)}%`, "--bar": props.color } as React.CSSProperties}
      title={dragging ? undefined : `${props.title}, ${scale.label(props.age)}`} {...(live ? drag : {})}>
      <span className="tl-diamond" />
      {!props.faint && !dragging && (
        <EdgeAge side={near ? "start" : "end"} age={props.age} min={scale.now} max={scale.horizon} label={`${props.title}, age`}
          onChange={props.onMove && ((age) => { props.onMove!(age); props.onDone?.(); })} />)}
      {dragging && <span className="tl-tip">{scale.label(props.age)}</span>}
    </span>
  );
}

/** A line between two phases that can be dragged, or moved with the arrow keys. */
function Divider(props: { age: number; name: string; kind: string; onMove: (age: number) => void; onDone: () => void }) {
  const scale = useScale();
  const [dragging, setDragging] = useState(false);
  const [typing, setTyping] = useState(false);
  const drag = useDrag((age) => { setDragging(true); props.onMove(age); }, (moved) => {
    setDragging(false);
    if (moved) props.onDone(); else setTyping(true);
  });
  return (
    <span className={`tl-divider is-${props.kind}${dragging ? " is-dragging" : ""}`} style={{ left: `${at(scale, props.age)}%` }}
      role="slider" tabIndex={0} aria-label={`${props.name} starts at`} aria-orientation="horizontal"
      aria-valuemin={scale.now + 1} aria-valuemax={scale.horizon} aria-valuenow={props.age}
      title={typing ? undefined : "Drag, or press to type"}
      onKeyDown={(e) => {
        if (e.target !== e.currentTarget) return;
        if (e.key === "Enter") { e.preventDefault(); setTyping(true); return; }
        const by = { ArrowLeft: -1, ArrowDown: -1, ArrowRight: 1, ArrowUp: 1, PageDown: -5, PageUp: 5 }[e.key];
        if (!by) return;
        e.preventDefault();
        props.onMove(props.age + by);
        props.onDone();
      }} {...drag}>
      {typing
        ? <span className="tl-divider-type" onPointerDown={(e) => e.stopPropagation()} onBlur={() => setTyping(false)}>
            <AgeInput age={props.age} min={scale.now + 1} max={scale.horizon} label={`${props.name} starts at age`}
              onChange={(age) => { props.onMove(age); props.onDone(); }} /></span>
        : <span className="tl-divider-age">{scale.label(props.age)}</span>}
    </span>
  );
}

/** Phases side by side, with a line to drag between each two. */
export function PhaseBar(props: {
  phases: { key: string; name: string; start: number; end: number; kind: string; sub?: React.ReactNode;
    /** Controls under the name. */
    body?: React.ReactNode }[];
  selected?: string;
  onSelect?: (key: string) => void;
  /** Move the start of a phase. Absent phases keep theirs. */
  onMove: (key: string, age: number) => void;
  onDone: () => void;
  fixed?: string[];
}) {
  const scale = useScale();
  return (
    <>
      {props.phases.map((p) => {
        const left = at(scale, p.start);
        const inside = <><span className="tl-phase-name">{p.name}</span>{p.sub && <span className="tl-phase-sub">{p.sub}</span>}</>;
        const style = { left: `${left}%`, width: `${at(scale, p.end + 1) - left}%` };
        const title = `${p.name}, ${scale.label(p.start)}–${scale.label(p.end)}`;
        if (p.body && props.onSelect) return (
          <div key={p.key} className={`tl-phase has-body is-${p.kind}`} style={style} aria-current={props.selected === p.key || undefined}>
            <button type="button" className="tl-phase-open" title={title} aria-expanded={props.selected === p.key}
              onClick={() => props.onSelect!(p.key)}>{inside}</button>
            {p.body}
          </div>
        );
        return props.onSelect
          ? <button type="button" key={p.key} className={`tl-phase is-${p.kind}`} style={style} title={title}
              aria-pressed={props.selected === p.key} onClick={() => props.onSelect!(p.key)}>{inside}</button>
          : <span key={p.key} className={`tl-phase is-${p.kind}`} style={style} title={title}>{inside}</span>;
      })}
      {props.phases.slice(1).filter((p) => !props.fixed?.includes(p.key)).map((p) => (
        <Divider key={p.key} age={p.start} name={p.name} kind={p.kind}
          onMove={(age) => props.onMove(p.key, age)} onDone={props.onDone} />
      ))}
    </>
  );
}

/** Ages, or years, along the track, at round numbers. Those that would run into an age in
 *  `beside`, which is shown some other way, are left out. */
export function Axis({ beside = [] }: { beside?: number[] }) {
  const scale = useScale();
  const step = scale.horizon - scale.now > 45 ? 10 : 5;
  const ticks = [];
  for (let age = scale.now + 1; age <= scale.horizon; age++) {
    if (Number(scale.label(age)) % step === 0
      && beside.every((other) => Math.abs(at(scale, age) - at(scale, other)) >= scale.label(age).length)) ticks.push(age);
  }
  return <>{ticks.map((age) => (
    <span key={age} className="tl-tick" style={{ left: `${at(scale, age)}%` }}>{scale.label(age)}</span>
  ))}</>;
}

/** When something starts or ends, in words: today, retirement, or an exact age. */
export function AgePoint(props: {
  edge: "start" | "end"; range: Ranged; life: Life;
  onChange: (patch: Ranged) => void;
}) {
  const { life, edge } = props;
  const tied = edge === "start" ? props.range.starts_at_retirement : props.range.ends_at_retirement;
  const age = edge === "start" ? props.range.start_age : props.range.end_age;
  const kind = tied ? "retirement" : age == null || (edge === "start" && age <= life.now) || (edge === "end" && age >= life.horizon)
    ? "open" : "age";
  const canTie = life.retire > life.now && life.retire <= life.horizon;
  const set = (value: number | null, tie = false) => props.onChange(edge === "start"
    ? { start_age: value, starts_at_retirement: tie } : { end_age: value, ends_at_retirement: tie });
  const middle = Math.round((life.now + life.horizon) / 2);
  return (
    <span className="age-point">
      <select value={kind} aria-label={edge === "start" ? "Starts" : "Ends"} onChange={(e) => {
        const to = e.target.value;
        if (to === "open") set(null);
        else if (to === "retirement") set(edge === "start" ? life.retire : life.retire - 1, true);
        else set(age ?? (edge === "start" ? Math.min(life.now + 5, props.range.end_age ?? life.horizon)
          : Math.max(middle, props.range.start_age ?? life.now)));
      }}>
        <option value="open">{edge === "start" ? "Now" : "For life"}</option>
        {(canTie || kind === "retirement") && <option value="retirement">{edge === "start" ? "At retirement" : "Until retirement"}</option>}
        <option value="age">{edge === "start" ? "At age" : "Through age"}</option>
      </select>
      {kind === "age" && (
        <NumberInput className="is-age" lazy value={age!} step={1} label={edge === "start" ? "Start age" : "Last age"}
          min={edge === "start" ? life.now : props.range.start_age ?? life.now}
          max={edge === "start" ? props.range.end_age ?? life.horizon : life.horizon} onChange={(v) => set(Math.round(v))} />
      )}
    </span>
  );
}
