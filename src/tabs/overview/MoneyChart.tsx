// Net worth over a whole life, with the plan's milestones under the years they fall in.
// Drawn as SVG in the page's own colors, so a change of theme needs nothing here.

import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from "react";
import { fmtAbout, fmtMoney, fmtShort } from "../../format";
import type { Milestone } from "../../milestones";
import type { FanSeries } from "../../types";
import { ageTicks, bandPath, lanesOf, placeLabels, roundTicks, smoothPath, type Point } from "./chart";

const HEIGHT = 300;
const TOP = 26;
const AXIS = 26;
const LANE = 24;
/** Room for the amounts, left of the first year. */
const GUTTER = 52;
/** How far down from the top edge the bands fade in, when they go past it. */
const FADE = 70;
const LABEL_FONT = "13px";

/** The width of a box that follows its container. */
function useWidth() {
  const ref = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);
  useLayoutEffect(() => {
    const el = ref.current!;
    const measure = () => setWidth(el.clientWidth);
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => observer.disconnect();
  }, []);
  return [ref, width] as const;
}

const canvas = document.createElement("canvas").getContext("2d");
function textWidth(text: string, bold: boolean): number {
  if (!canvas) return text.length * 7;
  canvas.font = `${bold ? 600 : 400} ${LABEL_FONT} ${getComputedStyle(document.body).fontFamily}`;
  return canvas.measureText(text).width;
}

/** Follow a drag of the retirement line, and hand over the age only once it is let go. */
function useRetireDrag(age: number | null, ageAt: (clientX: number) => number, onDone: (age: number) => void) {
  const [dragged, setDragged] = useState<number | null>(null);
  // after the drop the plan changes a moment later: hold the line where it was put
  useEffect(() => setDragged(null), [age]);
  const holding = useRef(false);
  return {
    age: dragged ?? age,
    dragging: dragged != null,
    handlers: {
      onPointerDown: (e: React.PointerEvent) => {
        if (e.button !== 0) return;
        e.preventDefault();
        e.currentTarget.setPointerCapture(e.pointerId);
        holding.current = true;
      },
      onPointerMove: (e: React.PointerEvent) => { if (holding.current) setDragged(ageAt(e.clientX)); },
      onPointerUp: () => {
        holding.current = false;
        if (dragged != null && dragged !== age) onDone(dragged); else setDragged(null);
      },
      onPointerCancel: () => { holding.current = false; setDragged(null); },
    },
  };
}

export interface MoneyChartProps {
  /** Index 0 is today, and index i is i years from now. */
  fan: FanSeries;
  /** Your age today. */
  now: number;
  /** Show up to this age. */
  until: number;
  /** How an age is written: the age itself, or the calendar year. */
  label: (age: number) => string;
  /** Both, for the readout: "Age 50, 2044". */
  fullLabel: (age: number) => string;
  /** Null when already retired. */
  retireAt: number | null;
  retireRange: [number, number];
  onRetireAt: (age: number) => void;
  milestones: Milestone[];
  /** The middle line as it was before a change that can still be undone. */
  before?: number[] | null;
  /** What you recorded in earlier years, by age. */
  recorded: { age: number; worth: number }[];
}

export function MoneyChart(props: MoneyChartProps) {
  const { fan, now, before, recorded } = props;
  const [ref, width] = useWidth();
  const id = useId();
  const [at, setAt] = useState<number | null>(null);
  const [mark, setMark] = useState<number | null>(null);

  const last = Math.min(props.until - now, fan.p50.length - 1);
  const until = now + last;
  const from = Math.min(now, ...recorded.map((r) => r.age));
  const plot = Math.max(width - GUTTER, 1);
  const x = (age: number) => GUTTER + ((age - from) / (until - from)) * plot;
  const ageAt = (clientX: number) => {
    const px = clientX - ref.current!.getBoundingClientRect().left;
    return from + ((px - GUTTER) / plot) * (until - from);
  };

  // Scaled to the middle line, so that the best futures do not flatten the working years.
  const seen = (values: number[]) => values.slice(0, last + 1);
  const middle = [...seen(fan.p50), ...seen(before ?? []), ...recorded.map((r) => r.worth)];
  const highest = Math.max(...middle, 1000);
  const top = Math.max(highest * 1.35, Math.min(Math.max(...seen(fan.p75)) * 1.05, highest * 1.6));
  const bottom = Math.min(0, ...seen(fan.p25), ...recorded.map((r) => r.worth));
  const y = (v: number) => TOP + (1 - (v - bottom) / (top - bottom)) * (HEIGHT - TOP);

  const line = (values: number[]): Point[] => seen(values).map((v, i) => [x(now + i), y(v)]);
  const clipped = seen(fan.p75).some((v) => v > top) || seen(fan.p95).some((v) => v > top);

  const [low, high] = props.retireRange;
  const retire = useRetireDrag(props.retireAt,
    (clientX) => Math.round(Math.min(Math.max(ageAt(clientX), low), high)), props.onRetireAt);

  // the line itself marks retirement, unless it is out of view
  const marks = useMemo(() => props.milestones.filter((m) => m.age <= until && !m.major), [props.milestones, until]);
  const places = useMemo(() => {
    const labels = marks.map((m) => ({
      x: GUTTER + ((m.age - from) / (until - from)) * plot,
      width: Math.ceil(textWidth(props.label(m.age), true) + textWidth(m.label, false)) + 16,
    }));
    return placeLabels(labels, GUTTER + plot);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [marks, from, until, plot, props.label]);

  // the axis counts in round years as well as in round ages
  const zero = Number(props.label(0));
  const shownAge = mark != null && marks[mark] ? marks[mark].age : at;
  const i = shownAge == null ? null : shownAge - now;
  const hoverAt = (clientX: number) => setAt(Math.round(Math.min(Math.max(ageAt(clientX), now), until)));

  return (
    <div className="money" ref={ref}>
      {width > 0 && (<>
      <div className="money-plot" style={{ height: HEIGHT + AXIS }} tabIndex={0} role="img"
        aria-label={`Net worth in a typical future: ${fmtAbout(fan.p50[0])} today, ${fmtAbout(fan.p50[last])} at ${until}. Use the arrow keys to read each year.`}
        onPointerMove={(e) => hoverAt(e.clientX)} onPointerDown={(e) => hoverAt(e.clientX)}
        onPointerLeave={() => setAt(null)} onBlur={() => setAt(null)}
        onKeyDown={(e) => {
          if (e.target !== e.currentTarget || (e.key !== "ArrowLeft" && e.key !== "ArrowRight")) return;
          e.preventDefault();
          setAt((a) => Math.min(until, Math.max(now, (a ?? now - 1) + (e.key === "ArrowRight" ? 1 : -1))));
        }}>
        <svg width={width} height={HEIGHT + AXIS} aria-hidden="true">
          <defs>
            <linearGradient id={`${id}fade`} gradientUnits="userSpaceOnUse" x1="0" x2="0" y1="0" y2={FADE}>
              <stop offset="0" stopColor="#fff" stopOpacity={clipped ? 0 : 1} />
              <stop offset="1" stopColor="#fff" />
            </linearGradient>
            <mask id={`${id}mask`} maskUnits="userSpaceOnUse" x="0" y="0" width={width} height={HEIGHT}>
              <rect width={width} height={HEIGHT} fill={`url(#${id}fade)`} />
            </mask>
          </defs>
          {roundTicks(bottom, top, 4).map((v) => (
            <g key={v}>
              <line className={v === 0 ? "money-zero" : "money-grid"} x1={GUTTER} x2={width} y1={y(v)} y2={y(v)} />
              <text className="money-tick" x={GUTTER - 10} y={y(v)} dy="0.32em" textAnchor="end">{fmtShort(v)}</text>
            </g>
          ))}
          <g mask={`url(#${id}mask)`}>
            <path className="money-wide" d={bandPath(line(fan.p95), line(fan.p5))} />
            <path className="money-half" d={bandPath(line(fan.p75), line(fan.p25))} />
            {before && <path className="money-before" d={smoothPath(line(before))} />}
            <path className="money-typical" d={smoothPath(line(fan.p50))} />
          </g>
          {recorded.map((r) => <circle key={r.age} className="money-recorded" cx={x(r.age)} cy={y(r.worth)} r="4" />)}
          {ageTicks(from + zero, until + zero).map((n) => n - zero).map((age) => (
            <text key={age} className="money-tick" x={x(age)} y={HEIGHT + 18}
              textAnchor={x(age) > width - 12 ? "end" : "middle"}>{props.label(age)}</text>
          ))}
          {i != null && <>
            <line className="money-cross" x1={x(shownAge!)} x2={x(shownAge!)} y1={TOP} y2={HEIGHT} />
            <circle className="money-dot" cx={x(shownAge!)} cy={y(fan.p50[i])} r="5" />
          </>}
        </svg>
        {retire.age != null && retire.age <= until && (
          <span className={`money-retire${retire.dragging ? " is-dragging" : ""}`} style={{ left: x(retire.age), height: HEIGHT }}
            role="slider" tabIndex={0} aria-label="Retirement age" aria-valuemin={low} aria-valuemax={high} aria-valuenow={retire.age}
            title={retire.dragging ? undefined : "Drag to retire at another age"} {...retire.handlers}
            onKeyDown={(e) => {
              const step = { ArrowLeft: -1, ArrowDown: -1, ArrowRight: 1, ArrowUp: 1 }[e.key];
              if (!step) return;
              e.preventDefault();
              const next = Math.min(high, Math.max(low, retire.age! + step));
              if (next !== retire.age) props.onRetireAt(next);
            }}>
            <span className="money-retire-label">Retire {props.label(retire.age)}</span>
          </span>
        )}
        {i != null && !retire.dragging && (
          <div className={`chart-tip money-readout${x(shownAge!) > width * 0.6 ? " is-left" : ""}`} style={{ left: x(shownAge!), top: TOP + 8 }} role="status">
            <span>{i === 0 ? "Today" : props.fullLabel(shownAge!)}</span>
            {mark != null && marks[mark] && <em>{marks[mark].label}{marks[mark].detail && `. ${marks[mark].detail}`}</em>}
            <strong>{i === 0 ? fmtMoney(fan.p50[0]) : fmtAbout(fan.p50[i])}</strong>
            {i > 0 && <span>Half of futures: {fmtShort(fan.p25[i])} to {fmtShort(fan.p75[i])}</span>}
            {i > 0 && <span>1 in 20 is below {fmtShort(fan.p5[i])}</span>}
          </div>
        )}
      </div>
      <ol className="life-marks" style={{ height: lanesOf(places) * LANE }}>
        {marks.map((m, k) => (
          <li key={`${m.age}-${m.label}`} className={mark === k ? "is-on" : ""} tabIndex={0}
            aria-label={[props.fullLabel(m.age), m.label, m.detail].filter(Boolean).join(". ")}
            onPointerEnter={() => setMark(k)} onPointerLeave={() => setMark(null)}
            onFocus={() => setMark(k)} onBlur={() => setMark(null)}>
            <span className="life-stem" style={{ left: x(m.age), height: places[k].lane * LANE + (places[k].side === "over" ? 3 : 12) }} />
            <span className={`life-mark is-${places[k].side}`} style={{ left: places[k].left, top: places[k].lane * LANE }}>
              <strong>{props.label(m.age)}</strong> {m.label}
            </span>
          </li>
        ))}
      </ol>
      </>)}
    </div>
  );
}
