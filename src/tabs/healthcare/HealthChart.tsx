import { useId, useState } from "react";
import { Row } from "../../components/Timeline";
import { InfoTip, fmtAbout } from "../../components/ui";
import { fmtShort } from "../../format";
import { scaleFor, totalOf, type HealthYear } from "../../healthcare";
import { KINDS } from "./kinds";

export interface Mark { age: number; label: string }

/** What healthcare comes to over the whole plan, which is also the key to the colors, next to
 *  what each year costs, stacked by kind and drawn on the scale of the rows below it. */
export default function HealthChart({ years, marks, label, at: word }: {
  years: HealthYear[]; marks: Mark[]; label: (age: number) => string; /** Goes before an age or a year. */ at: string;
}) {
  const [at, setAt] = useState<number | null>(null);
  const fade = useId();
  const { top, ticks, cut } = scaleFor(years);
  const count = years.length;
  const across = (i: number) => (i / count) * 100;
  const up = (v: number) => 100 - Math.min(v / top, 1) * 100;
  const sum = (of: (y: HealthYear) => number) => years.reduce((total, y) => total + of(y), 0);
  const kinds = KINDS.filter((k) => years.some((y) => y[k.id] > 1));
  // each kind sits on the ones before it, and holds its amount for the whole year
  const layers = kinds.map((k, n) => {
    const base = years.map((y) => kinds.slice(0, n).reduce((sum, below) => sum + y[below.id], 0));
    const tops = years.map((y, i) => up(base[i] + y[k.id]));
    const over = tops.map((v, i) => `L${across(i)},${v} L${across(i + 1)},${v}`);
    const under = years.map((_, i) => `L${across(i + 1)},${up(base[i])} L${across(i)},${up(base[i])}`).reverse();
    // the edge runs only over years that have some of it
    const edge = tops.map((v, i) => (years[i][k.id] <= 1 ? "" : `${i && years[i - 1][k.id] > 1 ? "L" : "M"}${across(i)},${v} L${across(i + 1)},${v}`));
    return { ...k, path: `M0,${up(base[0])} ${over.join(" ")} ${under.join(" ")} Z`, edge: edge.join(" "), total: sum((y) => y[k.id]) };
  });
  const care = years.findIndex((y) => y.longTerm > 1);
  const careYears = years.filter((y) => y.longTerm > 1).length;
  const costliest = years.reduce((a, b) => (totalOf(b) > totalOf(a) ? b : a), years[0]);
  const year = at == null ? null : years[Math.min(at, count - 1)];
  const move = (by: number) => setAt((now) => Math.min(Math.max((now ?? 0) + by, 0), count - 1));
  return (
    <Row className="health-chart"
      name={
        <div className="health-totals">
          <span className="stat-label">Over Your Life<InfoTip text="Everything you pay for healthcare from today to the end of the plan, in today's dollars, in a typical future. Insurance is counted after any subsidy." /></span>
          <strong className="stat-value">{fmtAbout(sum(totalOf))}</strong>
          {layers.length > 1 && layers.map((k) => (
            <span key={k.id} className="health-key"><span className="health-dot" style={{ background: k.color }} />{k.label}<b>{fmtAbout(k.total)}</b></span>
          ))}
        </div>
      }
      amount={<span className="health-ticks" aria-hidden="true">
        <span className="health-unit">Each Year</span>
        {ticks.map((v) => <span key={v} style={{ top: `${up(v)}%` }}>{fmtShort(v)}</span>)}
      </span>}>
      <div className="health-plot" tabIndex={0} role="img"
        aria-label={`Healthcare costs by year. The most is ${fmtAbout(totalOf(costliest))} ${word.toLowerCase()} ${label(costliest.age)}. Use the arrow keys to read each year.`}
        onPointerMove={(e) => {
          const box = e.currentTarget.getBoundingClientRect();
          setAt(Math.min(Math.max(Math.floor(((e.clientX - box.left) / box.width) * count), 0), count - 1));
        }}
        onPointerLeave={() => setAt(null)} onBlur={() => setAt(null)}
        onKeyDown={(e) => {
          const by = { ArrowLeft: -1, ArrowRight: 1 }[e.key];
          if (by) { e.preventDefault(); move(by); }
          if (e.key === "Escape") setAt(null);
        }}>
        {ticks.map((v) => <span key={v} className="health-grid" style={{ top: `${up(v)}%` }} />)}
        <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
          <defs><linearGradient id={fade} gradientUnits="userSpaceOnUse" x1="0" y1="0" x2="0" y2="45">
            <stop offset="0" stopColor="#fff" stopOpacity="0" /><stop offset="1" stopColor="#fff" /></linearGradient>
            <mask id={`${fade}m`} maskUnits="userSpaceOnUse" x="0" y="0" width="100" height="100"><rect width="100" height="100" fill={`url(#${fade})`} /></mask></defs>
          {layers.map((l) => (
            <g key={l.id} style={{ color: l.color }} mask={cut && l.id === "longTerm" ? `url(#${fade}m)` : undefined}>
              <path className="health-area" d={l.path} />
              <path className="health-edge" d={l.edge} vectorEffect="non-scaling-stroke" />
            </g>
          ))}
        </svg>
        {marks.map((m, i) => {
          const left = across(m.age - years[0].age);
          return <span key={m.label} className={i === 0 && marks.length > 1 && left > 10 ? "health-mark is-before" : "health-mark"}
            style={{ left: `${left}%` }}>{m.label}</span>;
        })}
        {cut && care >= 0 && !year && (
          <span className={across(care) > 50 ? "health-peak is-before" : "health-peak"}
            style={{ left: `${across(across(care) > 50 ? care : care + careYears)}%` }}>
            {fmtShort(Number(years[care].longTerm.toPrecision(3)))} a year ↑
          </span>
        )}
        {year && at != null && <>
          <span className="health-year" style={{ left: `${across(at)}%`, width: `${100 / count}%` }} />
          <span className="chart-tip health-tip" style={at > count / 2 ? { right: `${100 - across(at) + 1}%` } : { left: `${across(at + 1) + 1}%` }}>
            <span className="chart-tip-sub">{word} {label(year.age)}</span>
            <strong className="chart-tip-value">{fmtAbout(totalOf(year))}</strong>
            {kinds.filter((k) => year[k.id] > 1).map((k) => (
              <span key={k.id} className="health-key"><span className="health-dot" style={{ background: k.color }} />{k.label}<b>{fmtAbout(year[k.id])}</b></span>
            ))}
            {year.subsidy > 1 && <span className="chart-tip-sub">after {fmtAbout(year.subsidy)} in help</span>}
          </span>
        </>}
      </div>
    </Row>
  );
}
