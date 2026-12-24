// A grip on a scale, which only Assumptions uses.

import { useRef, useState } from "react";
import "./assumptions.css";

/** Something on a `data-scale` track that is dragged, or moved with the arrow keys. */
export function Grip(props: {
  value: number; min: number; max: number;
  /** The values at the two ends of the track. */
  from: number; to: number;
  label: string; text: string; step?: number; className?: string;
  /** Called as it moves. `onDone` follows once it is let go. */
  onMove: (value: number) => void; onDone: () => void;
}) {
  const { from, to, min, max } = props;
  const [dragging, setDragging] = useState(false);
  const held = useRef(false);
  const keep = (v: number) => Math.min(Math.max(Math.round(v), min), max);
  const release = () => {
    if (!held.current) return;
    held.current = false;
    setDragging(false);
    props.onDone();
  };
  return (
    <span className={["as-grip", dragging ? "is-dragging" : "", props.className ?? ""].join(" ").trim()}
      style={{ left: `${((props.value - from) / (to - from)) * 100}%` }}
      role="slider" tabIndex={0} aria-label={props.label} aria-orientation="horizontal"
      aria-valuemin={min} aria-valuemax={max} aria-valuenow={props.value} aria-valuetext={props.text}
      onPointerDown={(e) => {
        if (e.button !== 0) return;
        e.currentTarget.setPointerCapture(e.pointerId);
        held.current = true;
        setDragging(true);
      }}
      onPointerMove={(e) => {
        if (!held.current) return;
        const box = e.currentTarget.closest("[data-scale]")!.getBoundingClientRect();
        const value = keep(from + ((e.clientX - box.left) / box.width) * (to - from));
        if (value !== props.value) props.onMove(value);
      }}
      onPointerUp={release} onPointerCancel={release}
      onKeyDown={(e) => {
        const by = { ArrowLeft: -1, ArrowDown: -1, ArrowRight: 1, ArrowUp: 1, PageDown: -5, PageUp: 5 }[e.key];
        if (!by) return;
        e.preventDefault();
        const value = keep(props.value + by * (props.step ?? 1));
        if (value === props.value) return;
        props.onMove(value);
        props.onDone();
      }}>
      <span className="as-grip-text">{props.text}</span>
    </span>
  );
}
