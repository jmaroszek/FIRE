// What comes in and goes out each year, on the timeline's own scale. The figures beside it are
// for this year, or for the year being pointed at.

import { useState } from "react";
import { useScale } from "../../components/Timeline";
import { InfoTip, fmtAbout, fmtPct } from "../../components/ui";
import { fmtShort } from "../../format";
import { savedAt } from "../../stage";
import type { SimulateResult } from "../../types";
import { moneyIn, moneyTicks } from "./moneyFigures";

const HEIGHT = 100;

export default function MoneyChart({ income, spending, result, updating, startYear }: {
  income: number[]; spending: number[]; result: SimulateResult | null; updating: boolean; startYear: number;
}) {
  const scale = useScale();
  const [chosen, setChosen] = useState<number | null>(null);
  const years = spending.length;
  const out = spending.map((v, i) => v + (result?.taxes_median_real?.[i] ?? 0));
  const top = Math.max(...income, ...out, 1) * 1.06;
  const y = (v: number) => HEIGHT - (v / top) * HEIGHT;
  const steps = (values: number[]) => values.flatMap((v, i) => [`${i},${y(v)}`, `${i + 1},${y(v)}`]);
  const covered = out.map((v, i) => Math.min(v, income[i]));
  // The first stretch that savings pay for, when it is long and tall enough to carry its name.
  const gap = out.findIndex((_, i) => i + 10 <= years && [0, 5, 9].every((k) => out[i + k] - covered[i + k] > top * 0.17));
  const at = Math.min(chosen ?? 0, years - 1);
  const now = moneyIn(at, income, spending, result);
  const age = scale.now + at;
  const step = (by: number) => setChosen(Math.min(Math.max(at + by, 0), years - 1));
  const drawnShare = now.drawn != null && result ? now.drawn / Math.max(savedAt(result, at), 1) : null;

  return (
    <div className="cf-money">
      <div className="cf-year" aria-live="polite">
        <h2>{at === 0 ? "This year" : `Age ${age}`}<span>{at === 0 ? `Age ${age}` : startYear + at}</span></h2>
        <dl className={updating ? "is-updating" : ""}>
          <div className="is-income"><dt>Income</dt><dd>{fmtAbout(now.income)}</dd></div>
          <div className="is-out"><dt>Spending<InfoTip text="Living, medical and home costs, loans, children and one-time costs, in today's dollars." /></dt><dd>{fmtAbout(now.spending)}</dd></div>
          <div className="is-out"><dt>Tax</dt><dd>{now.tax == null ? "…" : fmtAbout(now.tax)}</dd></div>
          {now.drawn != null
            ? <div className="is-drawn"><dt>From savings<InfoTip text="What income does not cover. Around 4% of savings a year is a common starting point for a 30-year retirement. A shorter one can support more." /></dt>
                <dd>{fmtAbout(now.drawn)}</dd></div>
            : <div className="is-saved"><dt>Saved<InfoTip text={`Everything you put away${now.match >= 1 ? `, with ${fmtAbout(now.match)} from your employer` : ""}. Money put in a health account counts, even if it pays for care the same year.`} /></dt>
                <dd>{now.saved == null ? "…" : fmtAbout(now.saved)}</dd></div>}
        </dl>
        <p>{now.drawn != null
          ? drawnShare != null && drawnShare <= 1 ? `${fmtPct(drawnShare)} of your savings` : " "
          : now.savedShare != null ? `${fmtPct(now.savedShare, 0)} of what you take home` : " "}</p>
      </div>
      <div className="cf-chart" role="slider" tabIndex={0} aria-label="Year shown" aria-valuemin={scale.now} aria-valuemax={scale.horizon}
        aria-valuenow={age} aria-valuetext={`Age ${age}: income ${fmtAbout(now.income)}, spending ${fmtAbout(now.spending)}`}
        onPointerMove={(e) => {
          const box = e.currentTarget.getBoundingClientRect();
          setChosen(Math.min(Math.max(Math.floor(((e.clientX - box.left) / box.width) * years), 0), years - 1));
        }}
        onPointerLeave={() => setChosen(null)} onBlur={() => setChosen(null)}
        onKeyDown={(e) => {
          const by = { ArrowLeft: -1, ArrowDown: -1, ArrowRight: 1, ArrowUp: 1, PageDown: -5, PageUp: 5 }[e.key];
          if (!by) return;
          e.preventDefault();
          step(by);
        }}>
        {moneyTicks(top).map((v) => (
          <span key={v} className="cf-grid" style={{ top: `${y(v)}%` }}><span>{fmtShort(v)}</span></span>
        ))}
        <svg viewBox={`0 0 ${years} ${HEIGHT}`} preserveAspectRatio="none" aria-hidden="true">
          <path className="cf-covered" d={`M${steps(covered).join("L")}L${years},${HEIGHT}L0,${HEIGHT}Z`} />
          <path className="cf-drawn" d={`M${steps(out).join("L")}L${steps(covered).reverse().join("L")}Z`} />
          <path className="cf-income" d={`M${steps(income).join("L")}`} vectorEffect="non-scaling-stroke" />
        </svg>
        {gap >= 0 && <span className="cf-gap" style={{ left: `${(gap / years) * 100}%`, bottom: `${100 - y((out[gap] + covered[gap]) / 2)}%` }}>From savings</span>}
        {chosen != null && <span className="cf-cursor" style={{ left: `${(at / years) * 100}%`, width: `${100 / years}%` }} />}
      </div>
    </div>
  );
}
