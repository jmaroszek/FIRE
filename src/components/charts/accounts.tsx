// What goes into, sits in and comes out of each kind of account. All of these are one
// chart: layers over the years, with the amounts of the year pointed at written above it.
import React, { useMemo, useRef, useState } from "react";
import type { Data, Layout, PlotlyHTMLElement } from "plotly.js";
import { fmtPct, fmtShort } from "../../format";
import { POOL_LABELS, SOURCE_LABELS } from "../../labels";
import { rmdStartAge } from "../../math";
import { onLight, useTheme } from "../../theme";
import type { SimulateResult } from "../../types";
import {
  CONTRIB_COLORS, CONTRIB_LABELS, FLOW_COLORS, POOL_COLORS, POOL_ORDER, Plot, SOURCE_COLORS,
  baseLayout, config, lifeStageMarkers, type LifeMark,
} from "../chartShared";

type AxisMode = "age" | "year";
export interface Layer { key: string; label: string; color: string; values: number[] }
interface Reading { label: string; value: string; color?: string }

interface LayersProps {
  /** The age of each point. */
  ages: number[];
  axisMode: AxisMode; birthYear: number;
  /** Bottom of the stack first. Values below zero are drawn under the line. */
  layers: Layer[];
  shape: "bars" | "areas";
  marks?: LifeMark[];
  /** The age to read out while nothing is pointed at. */
  at?: number;
  /** What to call the sum, and the sum of each year, slivers left out of the layers included. */
  total?: string; totals?: number[];
  /** What to write above the chart in place of the sum and every layer. */
  reading?: (i: number) => Reading[];
  label: string;
  height?: number;
}

/** A short amount, and a dash for none. */
const amount = (v: number) => (Math.abs(v) < 1 ? "–" : `${v < 0 ? "−" : ""}${fmtShort(Math.abs(v))}`);

function LayersChart({ ages, axisMode, birthYear, layers, shape, marks, at, total = "Total", totals, reading, label, height = 320 }: LayersProps) {
  const light = useTheme((t) => t.theme === "light");
  const drawn = useRef<PlotlyHTMLElement | null>(null);
  const [pointed, setPointed] = useState<{ i: number; left: number; width: number } | null>(null);
  const offset = axisMode === "age" ? 0 : birthYear;
  const first = ages[0];

  const data = useMemo<Data[]>(() => layers.map((l) => (shape === "bars"
    ? { x: ages.map((a) => a + offset), y: l.values, type: "bar", name: l.label, hoverinfo: "skip",
        marker: { color: l.color, line: { width: 0 } } }
    : { x: ages.map((a) => a + offset), y: l.values, type: "scatter", mode: "lines", stackgroup: "one", name: l.label,
        hoverinfo: "skip", line: { width: 1, color: l.color }, fillcolor: `${l.color}80` }) as Data), [layers, ages, offset, shape]);
  const layout = useMemo<Partial<Layout>>(() => {
    const guides = lifeStageMarkers(axisMode, birthYear, marks ?? [], first);
    const years = ages.length;
    // a few bars stay bars, not blocks as wide as the chart
    const room = shape === "bars" ? Math.max(0.6, (8 - years) / 2) : 0;
    return {
      ...baseLayout, ...guides, height, showlegend: false, hovermode: false, dragmode: false,
      barmode: "relative", bargap: 0.28, barcornerradius: 3, margin: { l: 46, r: 14, t: 22, b: 28 },
      xaxis: { ...baseLayout.xaxis, showgrid: false, fixedrange: true, ...(years < 9 ? { dtick: 1, tick0: ages[0] + offset } : { nticks: 7 }),
        range: [ages[0] + offset - room, ages[years - 1] + offset + room] },
      yaxis: { ...baseLayout.yaxis, tickformat: "$.3~s", fixedrange: true, nticks: 5, rangemode: "tozero",
        zeroline: shape === "bars", zerolinecolor: "#6e7681", zerolinewidth: 1 },
    } as Partial<Layout>;
  }, [ages, axisMode, birthYear, first, height, marks, offset, shape]);

  const point = (i: number) => {
    const axis = (drawn.current as unknown as { _fullLayout?: { xaxis?: { _offset: number; l2p: (v: number) => number } } } | null)?._fullLayout?.xaxis;
    if (!axis || i < 0 || i >= ages.length) return;
    const step = Math.abs(axis.l2p(1) - axis.l2p(0));
    const width = shape === "bars" ? step : 1;
    setPointed({ i, width, left: axis._offset + axis.l2p(ages[i] + offset) - width / 2 });
  };
  const follow = (e: React.PointerEvent<HTMLDivElement>) => {
    const axis = (drawn.current as unknown as { _fullLayout?: { xaxis?: { _offset: number; p2l: (v: number) => number } } } | null)?._fullLayout?.xaxis;
    if (!axis) return;
    const near = Math.round(axis.p2l(e.clientX - e.currentTarget.getBoundingClientRect().left - axis._offset) - offset - first);
    point(Math.min(Math.max(near, 0), ages.length - 1));
  };

  const rest = Math.min(Math.max((at ?? first) - first, 0), ages.length - 1);
  const i = Math.min(pointed?.i ?? rest, ages.length - 1);
  const readings: Reading[] = reading ? reading(i) : [
    { label: total, value: amount(totals?.[i] ?? 0) },
    ...layers.map((l) => ({ label: l.label, value: amount(l.values[i] ?? 0), color: l.color })),
  ];
  return (
    <div className="layers">
      <dl className="layers-reading">
        <div className="layers-when"><dt>{axisMode === "age" ? "Age" : "Year"}</dt><dd>{ages[i] + offset}</dd></div>
        {readings.map((r) => (
          <div key={r.label}>
            <dt>{r.color && <i style={{ background: light ? onLight(r.color) : r.color }} />}{r.label}</dt>
            <dd className={r.value === "–" ? "is-none" : undefined}>{r.value}</dd>
          </div>
        ))}
      </dl>
      <div className="layers-plot" role="group" tabIndex={0} aria-label={`${label}. Use the left and right arrow keys to read each year.`}
        onPointerMove={follow} onPointerDown={follow}
        onPointerLeave={(e) => { if (e.pointerType === "mouse") setPointed(null); }} onBlur={() => setPointed(null)}
        onKeyDown={(e) => {
          if (e.key === "Escape") setPointed(null);
          if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return;
          e.preventDefault();
          point(Math.min(Math.max(i + (e.key === "ArrowRight" ? 1 : -1), 0), ages.length - 1));
        }}>
        <Plot data={data} layout={layout} config={config} style={{ width: "100%" }} onDraw={(gd) => { drawn.current = gd; }} />
        {pointed && <span className={`layers-cursor is-${shape}`} style={{ left: pointed.left, width: pointed.width }} />}
      </div>
    </div>
  );
}

const sumOf = (parts: (number[] | undefined)[], n: number) =>
  Array.from({ length: n }, (_, i) => parts.reduce((sum, p) => sum + (p?.[i] ?? 0), 0));

/** The layers worth a color, and the sum of all of them. `least` is the share of the busiest
 *  year below which a layer is only a sliver. */
function stacked(all: Layer[], least = 0.01): { layers: Layer[]; totals: number[] } {
  const parts = all.map((l) => l.values);
  const years = Math.max(0, ...parts.map((v) => v.length));
  const most = Math.max(1, ...sumOf(parts.map((v) => v.map(Math.abs)), years));
  return { layers: all.filter((l) => l.values.some((v) => Math.abs(v) > most * least)), totals: sumOf(parts, years) };
}

interface FlowProps { result: SimulateResult; axisMode: AxisMode; birthYear: number; retirementAge: number; at?: number }

const IN_ORDER = ["match", "trad", "roth", "hsa", "taxable", "cash"];

/** What goes into each account while there is pay to save from. */
export const ContributionsChart = React.memo(function ContributionsChart({ result, axisMode, birthYear, retirementAge, at }: FlowProps) {
  const { ages, layers, totals } = useMemo(() => {
    const flows = result.investing_real ?? {};
    // part-time work can fund retirement accounts after the main career ends
    const paid = result.ages.map((_, i) => ["match", "trad", "roth", "hsa"].some((k) => (flows[k]?.[i] ?? 0) > 1));
    const end = Math.max(result.ages.filter((a) => a < retirementAge).length, paid.lastIndexOf(true) + 1);
    const out = sumOf(Object.values(result.withdrawals_real ?? {}), end).map((v, i) => (result.ages[i] < retirementAge ? -v : 0));
    return { ages: result.ages.slice(0, end), ...stacked([
      ...IN_ORDER.map((k) => ({ key: k, label: k === "match" ? "Match" : CONTRIB_LABELS[k], color: CONTRIB_COLORS[k], values: (flows[k] ?? []).slice(0, end) })),
      { key: "out", label: "Taken Out", color: "#6e7681", values: out },
    ]) };
  }, [result, retirementAge]);
  if (!layers.length) return <p className="hint">Nothing is saved in the typical outcome. Spending and taxes use up the pay.</p>;
  return <LayersChart label="Saved each year" total="Saved" shape="bars" {...{ ages, layers, totals, axisMode, birthYear, at }} />;
});

/** What comes out of each account in retirement, required withdrawals included. */
export const WithdrawalsChart = React.memo(function WithdrawalsChart({ result, axisMode, birthYear, retirementAge, at }: FlowProps) {
  const { ages, layers, totals, marks } = useMemo(() => {
    const start = Math.max(result.ages.findIndex((a) => a >= retirementAge), 0);
    const taken = result.withdrawals_real ?? {};
    const n = result.ages.length;
    const layer = (key: string, label: string, color: string, parts: (number[] | undefined)[]): Layer =>
      ({ key, label, color, values: sumOf(parts, n).slice(start) });
    return {
      ages: result.ages.slice(start),
      ...stacked([
        layer("cash", "Cash", FLOW_COLORS.cash, [taken.cash]),
        layer("taxable", "Brokerage", FLOW_COLORS.taxable, [taken.taxable]),
        layer("trad", "Traditional", FLOW_COLORS.trad, [taken.trad]),
        layer("required", "Required", FLOW_COLORS.match, [result.rmds_median_real]),
        layer("roth", "Roth", FLOW_COLORS.roth, [taken.roth_basis, taken.roth_matured_conversions, taken.roth_earnings]),
        layer("hsa", "HSA", FLOW_COLORS.hsa, [taken.hsa]),
      ]),
      marks: [{ age: 59.5, label: "59½" }, { age: rmdStartAge(birthYear), label: "Required" }]
        .filter((m) => m.age > result.ages[start] && m.age < result.ages[n - 1]),
    };
  }, [result, retirementAge, birthYear]);
  if (!layers.length) return <p className="hint">Nothing is taken out in the typical outcome. Your income covers what you spend.</p>;
  return <LayersChart label="Taken out each year" total="Taken Out" shape="bars" {...{ ages, layers, totals, marks, axisMode, birthYear, at }} />;
});

/** What each kind of account holds, from today to the end of the plan. */
export const WealthFlowsChart = React.memo(function WealthFlowsChart({ result, axisMode, birthYear, retirementAge }: FlowProps) {
  const { ages, layers, totals, marks } = useMemo(() => ({
    // one more point than there are years: the first is today
    ages: [result.ages[0] - 1, ...result.ages],
    ...stacked(POOL_ORDER.filter((k) => result.pool_medians_real?.[k])
      .map((k) => ({ key: k, label: POOL_LABELS[k], color: POOL_COLORS[k], values: result.pool_medians_real[k] })), 0),
    marks: retirementAge > result.ages[0] ? [{ age: retirementAge, label: "Retire" }] : [],
  }), [result, retirementAge]);
  if (!layers.length) return <p className="hint">Nothing is held in the typical outcome.</p>;
  return <LayersChart label="Balance of each kind of account" shape="areas" at={ages[totals[totals.length - 1] > 1 ? totals.length - 1 : 0]}
    {...{ ages, layers, totals, marks, axisMode, birthYear }} />;
});

const OPEN_EARLY = ["cash", "taxable", "roth_basis", "roth_matured_conversions", "trad"] as const;

/** What could be spent without a penalty in each year before 59½, by where it is. */
export const AccessibilityChart = React.memo(function AccessibilityChart({ result, axisMode, birthYear, retirementAge }: FlowProps) {
  const { ages, layers, totals, marks } = useMemo(() => {
    // Everything opens at 59½. A longer axis would flatten the years this is about.
    const years = result.ages.filter((a) => a < 59.5);
    return {
      ages: years,
      ...stacked(OPEN_EARLY.filter((k) => result.accessibility_real[k]).map((k) => ({
        key: k, label: SOURCE_LABELS[k], color: SOURCE_COLORS[k], values: result.accessibility_real[k].slice(0, years.length) }))),
      marks: retirementAge > result.ages[0] ? [{ age: retirementAge, label: "Retire" }] : [],
    };
  }, [result, retirementAge]);
  if (!layers.length) return <p className="hint">Nothing can be reached before 59½ in the typical outcome.</p>;
  return <LayersChart label="Money you can reach before 59½" total="Reachable" shape="areas" at={retirementAge} height={260}
    {...{ ages, layers, totals, marks, axisMode, birthYear }} />;
});

/** Each year's conversion above the line, and the tax it costs below. */
export const ConversionsChart = React.memo(function ConversionsChart({ rows, axisMode, birthYear }: {
  rows: SimulateResult["ladder_schedule"]; axisMode: AxisMode; birthYear: number;
}) {
  const { ages, layers, byAge } = useMemo(() => {
    const start = Math.min(...rows.map((r) => r.age)), end = Math.max(...rows.map((r) => r.age));
    const years = Array.from({ length: end - start + 1 }, (_, i) => start + i);
    const found = new Map(rows.map((r) => [r.age, r]));
    return { ages: years, byAge: found, layers: [
      { key: "converted", label: "Converted", color: FLOW_COLORS.roth, values: years.map((a) => found.get(a)?.amount_real ?? 0) },
      { key: "tax", label: "Tax", color: "#f0883e", values: years.map((a) => -(found.get(a)?.conversion_tax_real ?? 0)) },
    ] };
  }, [rows]);
  const reading = (i: number): Reading[] => {
    const r = byAge.get(ages[i]);
    return [
      { label: "Converted", color: layers[0].color, value: amount(r?.amount_real ?? 0) },
      { label: "Tax", color: layers[1].color, value: amount(r?.conversion_tax_real ?? 0) },
      { label: "Next Dollar Taxed At", value: r ? fmtPct(r.marginal_rate, 0) : "–" },
      { label: "Traditional Left", value: amount(r?.trad_remaining_real ?? 0) },
    ];
  };
  return <LayersChart label="Converted each year, and the tax on it" shape="bars" {...{ ages, layers, axisMode, birthYear, reading }} />;
});
