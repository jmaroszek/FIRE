import { useEffect, useState } from "react";
import { fmtAbout, fmtChance, fmtShort } from "../../format";
import type { SurfaceResult } from "../../types";
import { agesOfTheTrade, spendingLimit, successAt } from "./explore";
import { ageTicks, scaleOf, smooth, useDrag, useWidth } from "./plot";

const HEIGHT = 320;

/** When to retire against how much to spend. Everything under the line meets the target, and
 *  the point can be dragged to try another plan. */
export default function TradeOff({ surface, plan, planRate, yearly, min, label, onUse }: {
  surface: SurfaceResult; plan: number;
  /** Success of the plan as it stands, which the chart can only estimate between its points. */
  planRate: number | undefined;
  /** Living costs in the first year of retirement, as planned now. */
  yearly: number;
  min: number; label: (age: number) => number;
  onUse: (age: number, scale: number) => void;
}) {
  const { ref, width } = useWidth();
  const scales = surface.spending_scales;
  const [least, most] = [scales[0], scales[scales.length - 1]];
  const [lo, hi] = agesOfTheTrade(surface, plan);
  const inside = (age: number) => Math.min(Math.max(age, Math.max(lo, min)), hi);
  const home = { age: inside(plan), scale: 1 };
  const [spot, setSpot] = useState(home);
  // a new plan starts from its own point again
  useEffect(() => setSpot(home), [plan, surface]); // eslint-disable-line react-hooks/exhaustive-deps
  const moved = spot.age !== plan || spot.scale !== 1;

  const frame = { left: 62, right: width - 18, top: 12, bottom: HEIGHT - 32 };
  const x = scaleOf([lo, hi], [frame.left, frame.right]);
  const y = scaleOf([least, most], [frame.bottom, frame.top]);
  const drag = useDrag({
    move: (px, py) => setSpot({ age: inside(Math.round(x.from(px))), scale: Math.min(Math.max(Math.round(y.from(py) * 100) / 100, least), most) }),
    drop: () => {},
  });
  const nudge = (years: number, share: number) => setSpot({
    age: inside(spot.age + years), scale: Math.min(Math.max(Math.round((spot.scale + share) * 100) / 100, least), most),
  });

  const limitAt = (level: number) => spendingLimit(surface, level).filter((p) => p.age >= lo && p.age <= hi);
  // the line itself is drawn through half years, and its two ends
  const path = (points: { age: number; scale: number }[]) => smooth(points
    .filter((p, i) => i === 0 || i === points.length - 1
      || (Number.isInteger(p.age * 2) && Math.min(p.age - points[0].age, points[points.length - 1].age - p.age) > 0.3))
    .map((p) => [x.to(p.age), y.to(p.scale)]));
  const works = limitAt(surface.threshold);
  const first = works[0];
  // the target line starts at the bottom edge and ends where it leaves the top
  const turning = first ? works.filter((p, i) => !p.capped || !works[i - 1]?.capped) : [];
  const rate = moved ? successAt(surface, spot.age, spot.scale) : planRate ?? successAt(surface, spot.age, spot.scale);
  const good = rate >= surface.threshold;
  const change = Math.round((spot.scale - 1) * 100);
  const roomy = first && x.to(hi) - x.to(works.find((p) => p.capped)?.age ?? hi) > 120;

  return (
    <div className="fr-trade">
      <div ref={ref} className="fr-chart">
        {width > 0 && (
          <svg width={width} height={HEIGHT} {...drag}>
            {first && <path className="fr-area" d={`${path(works)}L${x.to(works[works.length - 1].age)},${frame.bottom}L${x.to(first.age)},${frame.bottom}Z`} />}
            {scales.map((v) => (
              <g key={v} className="fr-grid">
                <line x1={frame.left} x2={frame.right} y1={y.to(v)} y2={y.to(v)} />
                <text x={frame.left - 10} y={y.to(v)} dy="0.35em" textAnchor="end">{fmtShort(yearly * v)}</text>
              </g>
            ))}
            {ageTicks(lo, hi, frame.right - frame.left).map((a) => (
              <text key={a} className={a === spot.age ? "fr-tick is-here" : "fr-tick"} x={x.to(a)} y={frame.bottom + 20} textAnchor="middle">{label(a)}</text>
            ))}
            <path className="fr-line is-over" d={path(turning)} />
            {roomy && <text className="fr-zone is-good" x={frame.right - 12} y={frame.bottom - 14} textAnchor="end">Meets your target</text>}
            {(!first || x.to(first.age) - frame.left > 110) && <text className="fr-zone" x={frame.left + 12} y={frame.top + 22}>Falls short</text>}
            {moved && plan >= lo && plan <= hi && (
              <g className="fr-home">
                <line x1={x.to(plan)} y1={y.to(1)} x2={x.to(spot.age)} y2={y.to(spot.scale)} />
                <circle cx={x.to(plan)} cy={y.to(1)} r={5} />
              </g>
            )}
            <circle className={good ? "fr-handle is-good" : "fr-handle"} role="slider" tabIndex={0} aria-label="Plan to try"
              aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(rate * 100)}
              aria-valuetext={`Retire at ${label(spot.age)} on ${fmtAbout(yearly * spot.scale)} a year, works in ${fmtChance(rate)} of futures`}
              cx={x.to(spot.age)} cy={y.to(spot.scale)} r={8}
              onKeyDown={(e) => {
                const by = ({ ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, 0.01], ArrowDown: [0, -0.01] } as Record<string, [number, number]>)[e.key];
                if (!by) return;
                e.preventDefault();
                nudge(...by);
              }} />
          </svg>
        )}
      </div>
      <div className="fr-reading">
        <span className={good ? "fr-rate is-good" : "fr-rate"}>{fmtChance(rate)}</span>
        <dl>
          <div><dt>Retire at</dt><dd>{label(spot.age)}</dd></div>
          <div><dt>Living costs</dt><dd>{fmtAbout(yearly * spot.scale)}<small> a year{change !== 0 && `, ${Math.abs(change)}% ${change > 0 ? "more" : "less"}`}</small></dd></div>
        </dl>
        {moved ? (
          <div className="fr-actions">
            <button type="button" className="primary" onClick={() => onUse(spot.age, spot.scale)}>Use this plan</button>
            <button type="button" className="ghost" onClick={() => setSpot(home)}>Reset</button>
          </div>
        ) : <p className="fr-caption">This is your plan. Drag the point to try another.</p>}
      </div>
    </div>
  );
}
