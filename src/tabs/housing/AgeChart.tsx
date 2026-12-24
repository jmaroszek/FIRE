// A quiet chart over a stretch of life: areas and lines named where they end, a readout
// under the pointer, and ages that are dragged on the chart itself.

import { useRef, useState } from "react";
import { fmtShort } from "../../format";

export type Values = (number | null)[];

/** Something drawn from a value for each age. An area with `base` fills from there up. */
export interface Layer { kind: "area" | "line"; tone: string; values: Values; base?: Values }

/** An age that can be dragged, or moved with the arrow keys. */
export interface Handle {
  name: string; age: number; text: string; min: number; max: number;
  /** Nothing is set yet, but it can be pulled into the chart. */
  idle?: boolean;
  /** Which side of the line the text is on, when it would meet another. */
  side?: "left" | "right";
  onMove: (age: number) => void; onDone: () => void;
}

interface Props {
  /** The age of the first value. */
  from: number;
  layers: Layer[];
  label: (age: number) => string;
  /** Names written on the chart: ending at an age and above an amount, or starting there and
   *  below it, which keeps both clear of a line that rises. */
  names?: { text: string; tone: string; age: number; at: number; under?: boolean }[];
  handles?: Handle[];
  marks?: { age: number; text: string }[];
  readout: (i: number) => { title: string; rows: { tone: string; name: string; value: string }[] } | null;
  title: string;
}

/** Three or four round amounts up to the top of the chart. */
export function roundTicks(top: number): number[] {
  const size = Math.pow(10, Math.floor(Math.log10(top / 3)));
  const step = [1, 2, 2.5, 5, 10].map((n) => n * size).find((s) => top / s < 5.5)!;
  return Array.from({ length: Math.floor(top / step) }, (_, i) => (i + 1) * step);
}

/** Runs of neighboring years that have a value, as [first, last]. */
function runs(values: Values): [number, number][] {
  const found: [number, number][] = [];
  values.forEach((v, i) => {
    if (v == null) return;
    const run = found[found.length - 1];
    if (run && run[1] === i - 1) run[1] = i; else found.push([i, i]);
  });
  return found;
}

export default function AgeChart(p: Props) {
  const plot = useRef<HTMLDivElement>(null);
  const [hover, setHover] = useState<number | null>(null);
  const [dragging, setDragging] = useState<string | null>(null);
  const count = p.layers[0].values.length;
  const last = p.from + count - 1;
  const every = p.layers.flatMap((l) => l.values.filter((v): v is number => v != null));
  const top = Math.max(...every, 1000) * 1.12;
  const low = Math.min(...every, 0) * 1.12;
  const x = (age: number) => ((age - p.from) / (count - 1)) * 100;
  const y = (v: number) => 100 - ((v - low) / (top - low)) * 100;
  const along = (values: Values, from: number, to: number) => {
    const points = [];
    for (let i = from; i <= to; i++) points.push(`${x(p.from + i)},${y(values[i] ?? 0)}`);
    return points;
  };
  const shape = (l: Layer) => runs(l.values).map(([a, b]) => {
    const edge = along(l.values, a, b);
    if (l.kind === "line") return `M${edge.join(" L")}`;
    const floor = l.base ? along(l.base, a, b).reverse() : [`${x(p.from + b)},${y(0)}`, `${x(p.from + a)},${y(0)}`];
    return `M${[...edge, ...floor].join(" L")} Z`;
  }).join(" ");
  const ageAt = (clientX: number) => {
    const box = plot.current!.getBoundingClientRect();
    return Math.round(p.from + Math.min(Math.max((clientX - box.left) / box.width, 0), 1) * (count - 1));
  };
  const step = count > 46 ? 10 : count > 12 ? 5 : 1;
  const ages = [];
  // round numbers as they are written, which may be calendar years
  for (let age = p.from; age <= last; age++) if (Number(p.label(age)) % step === 0) ages.push(age);
  const shown = hover == null || dragging ? null : p.readout(hover);
  const edge = (age: number) => (x(age) > 92 ? " is-left" : x(age) < 6 ? " is-right" : "");

  return (
    <div className="age-chart" role="group" aria-label={p.title}>
      <div className="age-plot" ref={plot} onPointerMove={(e) => setHover(ageAt(e.clientX) - p.from)} onPointerLeave={() => setHover(null)}>
        {roundTicks(top).map((v) => <span key={v} className="age-grid" style={{ top: `${y(v)}%` }}><span>{fmtShort(v)}</span></span>)}
        <span className="age-grid is-zero" style={{ top: `${y(0)}%` }} />
        <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
          {p.layers.map((l, i) => <path key={i} className={`is-${l.kind} tone-${l.tone}`} d={shape(l)} vectorEffect="non-scaling-stroke" />)}
        </svg>
        {p.marks?.filter((m) => m.age > p.from && m.age < last).map((m) => (
          <span key={m.text} className={`age-mark${edge(m.age)}`} style={{ left: `${x(m.age)}%` }}><span>{m.text}</span></span>
        ))}
        {p.names?.map((n) => (
          <span key={n.text} className={`age-name tone-${n.tone}${n.under ? " is-under" : ""}`}
            style={{ [n.under ? "left" : "right"]: `${n.under ? x(n.age) : 100 - x(n.age)}%`, top: `${y(n.at)}%` }}>{n.text}</span>
        ))}
        {shown && <span className="age-hover" style={{ left: `${(hover! / (count - 1)) * 100}%` }} />}
        {p.handles?.map((h) => (
          <Grip key={h.name} handle={h} at={x(h.age)} place={h.side ? ` is-${h.side}` : edge(h.age)}
            ageAt={ageAt} dragging={dragging === h.name} onDrag={(on) => setDragging(on ? h.name : null)} />
        ))}
        {shown && (
          <span className={`age-readout${hover! > count * 0.6 ? " is-left" : ""}`} style={{ left: `${(hover! / (count - 1)) * 100}%` }}>
            <strong>{shown.title}</strong>
            {shown.rows.map((r) => <span key={r.name} className={`tone-${r.tone}`}><span>{r.name}</span><b>{r.value}</b></span>)}
          </span>
        )}
      </div>
      <div className="age-axis" aria-hidden="true">
        {ages.map((age) => <span key={age} style={{ left: `${x(age)}%` }}>{p.label(age)}</span>)}
      </div>
    </div>
  );
}

function Grip({ handle: h, at, place, ageAt, dragging, onDrag }: {
  handle: Handle; at: number; place: string; ageAt: (clientX: number) => number; dragging: boolean; onDrag: (on: boolean) => void;
}) {
  const held = useRef(false);
  const move = (age: number) => h.onMove(Math.min(Math.max(age, h.min), h.max));
  const release = () => {
    if (held.current && dragging) h.onDone();
    held.current = false;
    onDrag(false);
  };
  return (
    <span className={`age-grip${place}${h.idle ? " is-idle" : ""}${dragging ? " is-dragging" : ""}`} style={{ left: `${at}%` }}
      role="slider" tabIndex={0} aria-label={h.name} aria-valuemin={h.min} aria-valuemax={h.max} aria-valuenow={h.age} aria-valuetext={h.text}
      title={dragging ? undefined : "Drag to change"}
      onPointerDown={(e) => { if (e.button === 0) { e.currentTarget.setPointerCapture(e.pointerId); held.current = true; } }}
      onPointerMove={(e) => {
        if (!held.current) return;
        const age = ageAt(e.clientX);
        if (!dragging && age === h.age) return;
        onDrag(true);
        move(age);
      }}
      onPointerUp={release} onPointerCancel={release}
      onKeyDown={(e) => {
        const by = { ArrowLeft: -1, ArrowDown: -1, ArrowRight: 1, ArrowUp: 1, PageDown: -5, PageUp: 5 }[e.key];
        if (!by) return;
        e.preventDefault();
        move(h.age + by);
        h.onDone();
      }}><span>{h.text}</span></span>
  );
}
