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

const ScaleContext = createContext<Scale | null>(null);
const useScale = () => useContext(ScaleContext)!;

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

export function Timeline({ scale, children, className, onEscape }: {
  scale: Scale; children: React.ReactNode; className?: string; onEscape?: () => void;
}) {
  return (
    <ScaleContext.Provider value={scale}>
      <div className={["timeline", className ?? ""].join(" ").trim()}
        onKeyDown={(e) => { if (e.key === "Escape") onEscape?.(); }}>{children}</div>
    </ScaleContext.Provider>
  );
}

/** One row: what it is, its amount, and a track for bars and points. */
export function Row(props: {
  name: React.ReactNode; amount?: React.ReactNode; children?: React.ReactNode;
  detail?: React.ReactNode; className?: string; open?: boolean;
}) {
  const scale = useScale();
  return (
    <div className={["tl-item", props.open ? "is-open" : "", props.className ?? ""].join(" ").trim()}>
      <div className="tl-row">
        <div className="tl-name">{props.name}</div>
        <div className="tl-amount">{props.amount}</div>
        <div className="tl-track" data-track>
          {scale.phases.slice(1).map((p) => (
            <span key={p.start} className={`tl-line is-${p.kind}`} style={{ left: `${at(scale, p.start)}%` }} />
          ))}
          {props.children}
        </div>
      </div>
      {props.open && props.detail && <div className="tl-detail">{props.detail}</div>}
    </div>
  );
}

/** A bar over a range of ages. Drag an end to change it, or the middle to move it all. */
export function Bar(props: {
  start: number; end: number; color: string; label?: string; title: string;
  /** Makes the label an amount that can be typed over. */
  amount?: { value: number; step: number; label: string; onChange: (v: number) => void };
  soft?: boolean; selected?: boolean;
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
  /** Hidden when it does not fit before `until`, the age where something else starts. */
  label?: string; until?: number;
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
  const near = at(scale, props.age) > 82;
  return (
    <span className={["tl-point", props.faint ? "is-faint" : "", live ? "is-live" : "", near ? "is-near-end" : ""].join(" ").trim()}
      style={{ left: `${at(scale, props.age)}%`, "--bar": props.color,
        width: props.until == null ? undefined : `${at(scale, props.until) - at(scale, props.age)}%` } as React.CSSProperties}
      title={dragging ? undefined : `${props.title}, ${scale.label(props.age)}`} {...(live ? drag : {})}>
      <span className="tl-diamond" />
      {props.label && <span className={props.until == null ? "tl-point-label" : "tl-point-label is-fitted"}><span>{props.label}</span></span>}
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
      title={typing ? undefined : `Drag, or press to type an age`}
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
            <NumberInput className="is-age" lazy autoFocus value={props.age} step={1} min={scale.now + 1} max={scale.horizon}
              label={`${props.name} starts at age`} onChange={(v) => { props.onMove(Math.round(v)); props.onDone(); }} /></span>
        : <span className="tl-divider-age">{scale.label(props.age)}</span>}
    </span>
  );
}

/** Phases side by side, with a line to drag between each two. */
export function PhaseBar(props: {
  phases: { key: string; name: string; start: number; end: number; kind: string; sub?: React.ReactNode }[];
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

/** Ages, or years, along the track. */
export function Axis() {
  const scale = useScale();
  const step = scale.horizon - scale.now > 45 ? 10 : 5;
  const ticks = [];
  for (let age = Math.ceil((scale.now + 1) / step) * step; age <= scale.horizon; age += step) ticks.push(age);
  return <>{ticks.map((age) => (
    <span key={age} className="tl-tick" style={{ left: `${at(scale, age)}%` }}>{scale.label(age)}</span>
  ))}</>;
}

/** Yearly amounts drawn on the timeline's own scale: money in as a line, spending as an area. */
export function MoneyShape(props: { income: number[]; spending: number[]; money: (v: number) => string }) {
  const scale = useScale();
  const [hover, setHover] = useState<number | null>(null);
  const years = props.spending.length;
  const top = Math.max(...props.income, ...props.spending, 1) * 1.08;
  const steps = (values: number[]) => values.map((v, i) => {
    const y = 100 - (v / top) * 100;
    return `${i === 0 ? "M" : "L"}${(i / years) * 100},${y} L${((i + 1) / years) * 100},${y}`;
  }).join(" ");
  const i = hover == null ? null : Math.min(Math.max(hover - scale.now, 0), years - 1);
  return (
    <div className="tl-shape" data-track
      onPointerMove={(e) => {
        const box = e.currentTarget.getBoundingClientRect();
        setHover(scale.now + Math.floor(((e.clientX - box.left) / box.width) * years));
      }}
      onPointerLeave={() => setHover(null)}>
      <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
        <path className="tl-spending" d={`${steps(props.spending)} L100,100 L0,100 Z`} />
        <path className="tl-income" d={steps(props.income)} vectorEffect="non-scaling-stroke" />
      </svg>
      {i != null && (
        <span className={`tl-readout${i > years * 0.6 ? " is-left" : ""}`} style={{ left: `${((i + 0.5) / years) * 100}%` }}>
          <strong>{scale.label(scale.now + i)}</strong>
          <span className="is-in">In {props.money(props.income[i])}</span>
          <span className="is-out">Out {props.money(props.spending[i])}</span>
        </span>
      )}
    </div>
  );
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
        <option value="open">{edge === "start" ? "Now" : "For Life"}</option>
        {(canTie || kind === "retirement") && <option value="retirement">{edge === "start" ? "At Retirement" : "Until Retirement"}</option>}
        <option value="age">{edge === "start" ? "At Age" : "Through Age"}</option>
      </select>
      {kind === "age" && (
        <NumberInput className="is-age" lazy value={age!} step={1} label={edge === "start" ? "Start age" : "Last age"}
          min={edge === "start" ? life.now : props.range.start_age ?? life.now}
          max={edge === "start" ? props.range.end_age ?? life.horizon : life.horizon} onChange={(v) => set(Math.round(v))} />
      )}
    </span>
  );
}
