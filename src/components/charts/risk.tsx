// Outcome distributions and robustness: histograms, when plans fall short, longevity, history.
import React from "react";
import type { Data, Layout, Shape } from "plotly.js";
import type { SimulateResult } from "../../types";
import { median } from "../../math";
import {
  ACCENT, Plot, baseLayout, config, lifeStageMarkers,
} from "../chartShared";


type HistUnit = "money" | "percent" | "years" | "number";

const histTickFormat = (u: HistUnit): string | undefined =>
  u === "money" ? "$.3~s" : u === "percent" ? ".0%" : undefined;

export const HistogramChart = React.memo(function HistogramChart(props: {
  values: number[];
  title: string;
  xTitle: string;
  unit?: HistUnit;
  color?: string;
  markers?: { value: number; label: string; color?: string }[];
  uirevision?: string;
  height?: number;
  // Fixed binning instead of auto (e.g. 50k buckets to 500k). When set with
  // clampOverflow, values at/above `end` are folded into the final bin so a long
  // tail becomes a single "end+" bucket rather than stretching the axis.
  bins?: { start: number; size: number; end: number };
  clampOverflow?: boolean;
}) {
  const unit = props.unit ?? "money";
  const color = props.color ?? "rgba(88,166,255,0.55)";
  const bins = props.bins;
  const values = bins && props.clampOverflow
    ? props.values.map((v) => Math.min(v, bins.end - bins.size / 2))
    : props.values;
  const markers = props.markers ?? [{ value: median(props.values), label: "Median", color: ACCENT }];
  const hoverX = unit === "money" ? "%{x:$,.0f}" : unit === "percent" ? "%{x:.0%}" : "%{x:,.0f}";
  const shapes: Partial<Shape>[] = markers
    .filter((mk) => !bins || (mk.value >= bins.start && mk.value <= bins.end))
    .map((mk) => ({
      type: "line", x0: mk.value, x1: mk.value, y0: 0, y1: 1, yref: "paper",
      line: { color: mk.color ?? ACCENT, width: 1.5, dash: "dash" },
    }));
  const annotations = markers
    .filter((mk) => !bins || (mk.value >= bins.start && mk.value <= bins.end))
    .map((mk) => ({
      x: mk.value, y: 1, yref: "paper" as const, yanchor: "bottom" as const,
      text: mk.label, showarrow: false, font: { color: mk.color ?? ACCENT, size: 11 },
    })) as any[];
  // Label the clamped overflow bin so the final bar reads as "everything ≥ end",
  // not as a literal value at `end` (the histogram's silent-truncation trap).
  if (bins && props.clampOverflow) {
    const compact = unit === "money"
      ? new Intl.NumberFormat("en-US", { notation: "compact", style: "currency", currency: "USD", maximumFractionDigits: 0 }).format(bins.end)
      : unit === "percent" ? `${Math.round(bins.end * 100)}%` : `${bins.end}`;
    annotations.push({
      x: bins.end - bins.size / 2, y: 1, yref: "paper" as const, yanchor: "bottom" as const,
      xanchor: "center" as const, text: `${compact}+`, showarrow: false,
      font: { color: "#8b949e", size: 10 },
    });
  }
  return (
    <Plot
      data={[{
        x: values, type: "histogram",
        ...(bins
          ? { xbins: { start: bins.start, end: bins.end, size: bins.size }, autobinx: false }
          : { nbinsx: 40 }),
        marker: { color, line: { color: "#1c2128", width: 0.5 } },
        hovertemplate: `${hoverX}<br>%{y} futures<extra></extra>`,
      } as Data]}
      layout={{
        ...baseLayout, height: props.height ?? 300, showlegend: false, bargap: 0.02,
        hovermode: "x", uirevision: props.uirevision ?? props.title,
        shapes, annotations: annotations as Layout["annotations"],
        xaxis: {
          ...baseLayout.xaxis, tickformat: histTickFormat(unit),
          title: { text: props.xTitle },
          ...(bins ? { range: [bins.start, bins.end] } : {}),
        },
        yaxis: { ...baseLayout.yaxis, title: { text: "Futures" } },
        title: { text: props.title, font: { size: 14 } },
      }}
      config={config}
      style={{ width: "100%" }}
    />
  );
});

/** When plans first fall short, on a scale that starts at retirement. */
export const RuinAgeChart = React.memo(function RuinAgeChart(props: {
  data: SimulateResult["age_at_ruin"]; from: number; to: number;
  /** Added to each age, to count in calendar years. */
  offset?: number; height?: number;
}) {
  const { ages, counts } = props.data;
  const offset = props.offset ?? 0;
  let running = 0;
  const soFar = counts.map((c) => (running += c));
  return (
    <Plot
      data={[{
        x: ages.map((a) => a + offset), y: counts, type: "bar", marker: { color: "#ff7b72cc" },
        customdata: soFar,
        hovertemplate: "%{x}: %{y} futures<br>%{customdata} by then<extra></extra>",
      }]}
      layout={{
        ...baseLayout, height: props.height ?? 240, showlegend: false, hovermode: "x", bargap: 0.25,
        margin: { l: 34, r: 10, t: 10, b: 28 },
        xaxis: { ...baseLayout.xaxis, showgrid: false, showspikes: false, range: [Math.min(props.from, ages[0]) + offset - 0.7, props.to + offset + 0.7] },
        yaxis: { ...baseLayout.yaxis, nticks: 4, rangemode: "tozero" },
      }}
      config={config}
      style={{ width: "100%" }}
    />
  );
});

/** Three things that can be true at each age: the money lasts, it has run short, or you are
 *  no longer alive to need it. Death and markets are independent, so the shares multiply. */
export const LastingChart = React.memo(function LastingChart(props: {
  result: SimulateResult; axisMode: "age" | "year"; retirementAge?: number; birthYear?: number; height?: number;
}) {
  const { ages, years, survival_curve: funded, longevity } = props.result;
  const x = props.axisMode === "age" ? ages : years;
  const alive = longevity?.alive ?? ages.map(() => 1);
  const lasts = funded.map((f, i) => f * alive[i]);
  const short = funded.map((f, i) => (1 - f) * alive[i]);
  const gone = alive.map((a) => 1 - a);
  const area = (name: string, y: number[], color: string, fill: string, hover: string): Data => ({
    x, y, type: "scatter", mode: "lines", stackgroup: "one", name,
    line: { width: 1.5, color }, fillcolor: color + fill, hovertemplate: `${hover}<extra></extra>`,
  } as Data);
  // each name sits inside its own area, where that is tallest and still clear of the edges
  const place = (y: number[], under: number[], text: string, color: string, least: number) => {
    const [first, last] = [Math.floor(x.length * 0.12), Math.ceil(x.length * 0.86)];
    let at = first;
    for (let i = first; i < last; i++) if (y[i] > y[at]) at = i;
    return y[at] < least ? [] : [{ x: x[at], y: under[at] + y[at] / 2, text, showarrow: false, font: { color, size: 12 } }];
  };
  const zero = ages.map(() => 0);
  const notes = [
    ...place(lasts.map((v, i) => (i > x.length * 0.25 ? v : 0)), zero, "Money lasts", "#3fb950", 0.1),
    ...place(short, lasts, "Falls short", "#ff7b72", 0.075),
    ...place(gone, lasts.map((v, i) => v + short[i]), "No longer alive", "#8b949e", 0.1),
  ];
  const marks = props.retirementAge == null ? { shapes: [], annotations: [] }
    : lifeStageMarkers(props.axisMode, props.birthYear, [{ age: props.retirementAge, label: "Retire", color: "#8b949e" }], ages[0]);
  return (
    <Plot
      data={[
        area("Money Lasts", lasts, "#3fb950", "33", "Money lasts %{y:.0%}"),
        area("Falls Short", short, "#ff7b72", "66", "Falls short %{y:.0%}"),
        ...(longevity ? [area("No Longer Alive", gone, "#8b949e", "14", "No longer alive %{y:.0%}")] : []),
      ]}
      layout={{
        ...baseLayout, height: props.height ?? 300, hovermode: "x unified", showlegend: false,
        margin: { l: 46, r: 14, t: 24, b: 28 },
        shapes: marks.shapes, annotations: [...marks.annotations, ...notes] as Layout["annotations"],
        xaxis: { ...baseLayout.xaxis, showgrid: false },
        yaxis: { ...baseLayout.yaxis, tickformat: ".0%", range: [0, 1], tickvals: [0, 0.5, 1], fixedrange: true },
      }}
      config={config}
      style={{ width: "100%" }}
    />
  );
});

/** Ending wealth had the plan's retirement begun in each year of actual history. Years in
 *  which it fell short are red, and tall enough to see even when nothing was left. */
export const HistoryChart = React.memo(function HistoryChart(props: {
  data: NonNullable<SimulateResult["history"]>; height?: number;
}) {
  const { retirement_years: years, ending_real: ending, failed_age: failedAge } = props.data;
  const floor = Math.max(...ending) * 0.02;
  const bars = (failed: boolean): Data => {
    const at = years.map((_, i) => i).filter((i) => (failedAge[i] != null) === failed);
    return {
      x: at.map((i) => years[i]), y: at.map((i) => Math.max(ending[i], floor)), type: "bar",
      name: failed ? "Fell Short" : "Worked", marker: { color: failed ? "#ff7b72cc" : "#3fb95088" },
      customdata: at.map((i) => (failed ? failedAge[i] as number : ending[i])),
      hovertemplate: failed ? "Retired in %{x}<br>fell short at %{customdata}<extra></extra>"
        : "Retired in %{x}<br>%{customdata:$,.3s} left at the end<extra></extra>",
    } as Data;
  };
  return (
    <Plot
      data={[bars(false), ...(failedAge.some((a) => a != null) ? [bars(true)] : [])]}
      layout={{
        ...baseLayout, height: props.height ?? 240, barmode: "overlay", bargap: 0.25, showlegend: false, hovermode: "closest",
        margin: { l: 46, r: 10, t: 10, b: 28 },
        xaxis: { ...baseLayout.xaxis, showgrid: false, showspikes: false },
        yaxis: { ...baseLayout.yaxis, tickformat: "$.3~s", nticks: 4, rangemode: "tozero" },
      }}
      config={config}
      style={{ width: "100%" }}
    />
  );
});
