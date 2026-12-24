import { useEffect, useId, useState } from "react";
import { fmtChance, fmtPct } from "../../format";
import type { SweepResult } from "../../types";
import { agesThatMatter } from "./explore";
import { ageTicks, scaleOf, smooth, useDrag, useWidth } from "./plot";

const HEIGHT = 300;

/** Success at each retirement age, with the planned age as a point to drag along the curve. */
export default function AgeCurve({ sweep, plan, earliest, min, label, onPick }: {
  sweep: SweepResult; plan: number; earliest: number | null;
  /** The youngest age that can be planned. */
  min: number;
  /** An age as the person counts, in ages or in calendar years. */
  label: (age: number) => number;
  onPick: (age: number) => void;
}) {
  const { ref, width } = useWidth();
  const clip = useId();
  const [dragged, setDragged] = useState<number | null>(null);
  const [over, setOver] = useState<number | null>(null);
  useEffect(() => setDragged(null), [plan]);

  const ages = Object.keys(sweep.sweep).map(Number).sort((a, b) => a - b);
  const success = ages.map((a) => sweep.sweep[String(a)]);
  const last = ages[ages.length - 1];
  const [lo, hi] = agesThatMatter(ages, success, earliest == null ? [plan] : [plan, earliest]);
  const rate = (age: number) => sweep.sweep[String(age)] ?? 0;
  const shown = ages.filter((a) => a >= lo && a <= hi);

  const frame = { left: 46, right: width - 18, top: 40, bottom: HEIGHT - 54 };
  const x = scaleOf([lo, hi], [frame.left, frame.right]);
  const y = scaleOf([0, 1], [frame.bottom, frame.top]);
  const step = x.to(lo + 1) - x.to(lo);
  const ageAt = (px: number) => Math.min(Math.max(Math.round(x.from(px)), Math.max(lo, min)), hi);
  const pick = (age: number) => { if (age !== plan) onPick(age); };
  const drag = useDrag({
    move: (px) => setDragged(ageAt(px)),
    drop: () => { if (dragged != null) pick(dragged); },
    over: (px) => setOver(px == null ? null : ageAt(px)),
  });

  const here = Math.min(Math.max(dragged ?? plan, lo), hi);
  const line = smooth(shown.map((a) => [x.to(a), y.to(rate(a))]));
  const goal = y.to(sweep.threshold);
  const crossed = earliest != null && here > earliest && x.to(here) - x.to(earliest) < 120;
  const flag = (age: number, kind: string) => {
    const at = Math.min(Math.max(x.to(age), 50), width - 50);
    return (
      <g className={`fr-flag ${kind}`}>
        <line x1={x.to(age)} x2={x.to(age)} y1={28} y2={frame.bottom} />
        <rect x={at - 50} y={4} width={100} height={24} rx={12} />
        <text x={at} y={16} dy="0.35em" textAnchor="middle">{label(age)} · {fmtChance(rate(age))}</text>
      </g>
    );
  };

  return (
    <div ref={ref} className="fr-chart">
      {width > 0 && (
        <svg width={width} height={HEIGHT} {...drag}>
          <defs>
            <clipPath id={`${clip}-over`}><rect x={0} y={0} width={width} height={goal} /></clipPath>
            <clipPath id={`${clip}-under`}><rect x={0} y={goal} width={width} height={HEIGHT} /></clipPath>
          </defs>
          {earliest != null && earliest <= hi && (
            <g className="fr-works">
              <rect x={x.to(Math.max(earliest, lo))} y={frame.top} width={frame.right - x.to(Math.max(earliest, lo))} height={frame.bottom - frame.top} />
              {frame.right - x.to(earliest) > 130 && (
                // at the start of the area, unless the planned age would cross it out
                <text x={crossed ? frame.right - 12 : x.to(earliest) + 12} textAnchor={crossed ? "end" : "start"} y={frame.bottom - 14}>Works from {label(earliest)}</text>
              )}
            </g>
          )}
          {[0, 0.5, 1].map((v) => (
            <g key={v} className="fr-grid">
              <line x1={frame.left} x2={frame.right} y1={y.to(v)} y2={y.to(v)} />
              <text x={frame.left - 10} y={y.to(v)} dy="0.35em" textAnchor="end">{fmtPct(v, 0)}</text>
            </g>
          ))}
          <g className="fr-target">
            <line x1={frame.left} x2={frame.right} y1={goal} y2={goal} />
            <text x={frame.left + 6} y={goal + 16}>{fmtPct(sweep.threshold, 0)} target</text>
          </g>
          <path className="fr-line is-under" d={line} clipPath={`url(#${clip}-under)`} />
          <path className="fr-line is-over" d={line} clipPath={`url(#${clip}-over)`} />
          {ageTicks(lo, hi, frame.right - frame.left).map((a) => (
            <text key={a} className={a === here ? "fr-tick is-here" : "fr-tick"} x={x.to(a)} y={frame.bottom + 18} textAnchor="middle">{label(a)}</text>
          ))}
          {step >= 26 && shown.slice(1).map((a) => {
            const gain = Math.round((rate(a) - rate(a - 1)) * 100);
            return gain > 0 && (
              <text key={a} className="fr-gain" x={x.to(a)} y={frame.bottom + 40} textAnchor="middle"
                style={{ opacity: 0.45 + Math.min(gain / 20, 0.55) }}>+{gain}</text>
            );
          })}
          {over != null && dragged == null && over !== plan && flag(over, "is-passing")}
          {flag(here, rate(here) >= sweep.threshold ? "is-plan is-good" : "is-plan")}
          <circle className="fr-handle" role="slider" tabIndex={0} aria-label="Retirement age" aria-valuemin={min} aria-valuemax={last}
            aria-valuenow={here} aria-valuetext={`${label(here)}, works in ${fmtChance(rate(here))} of futures`}
            cx={x.to(here)} cy={y.to(rate(here))} r={8}
            onKeyDown={(e) => {
              const by = { ArrowLeft: -1, ArrowDown: -1, ArrowRight: 1, ArrowUp: 1 }[e.key];
              if (!by) return;
              e.preventDefault();
              pick(Math.min(Math.max(plan + by, min), last));
            }} />
        </svg>
      )}
      {step >= 26 && <p className="fr-caption">The small numbers are the points that each extra year of work adds.</p>}
    </div>
  );
}
