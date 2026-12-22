// Spending: actuals vs plan, preview, depth, fulfillment, healthcare cost.
import React from "react";
import type { Data, Layout, Shape } from "plotly.js";
import type { Scenario, SimulateResult } from "../../types";
import {
  ACCENT, Plot, baseLayout, config, lifeStageMarkers, type LifeMark,
} from "../chartShared";
import { SeriesChart } from "./series";


/** What each recorded year cost, in today's dollars, against what the plan expects now. */
export function RecordedSpendingChart(props: { years: number[]; spending: number[]; planned: number }) {
  return (
    <Plot
      data={[{ x: props.years, y: props.spending, type: "bar", width: Math.min(0.5, props.years.length * 0.12), name: "Spending", marker: { color: ACCENT },
        hovertemplate: "%{x}: %{y:$,.0f}<extra></extra>" }]}
      layout={{
        ...baseLayout, height: 260, bargap: 0.5, showlegend: false,
        yaxis: { ...baseLayout.yaxis, tickformat: "$.3~s", rangemode: "tozero" },
        xaxis: { ...baseLayout.xaxis, type: "category" },
        shapes: props.planned > 0 ? [{ type: "line", xref: "paper", x0: 0, x1: 1, y0: props.planned, y1: props.planned,
          line: { color: "#d29922", width: 1.5, dash: "dash" } }] : [],
        annotations: props.planned > 0 ? [{ xref: "paper", x: 1, y: props.planned, xanchor: "right", yanchor: "bottom",
          showarrow: false, text: "In Your Plan Now", font: { color: "#d29922", size: 11 } }] as Layout["annotations"] : [],
      }}
      config={config}
      style={{ width: "100%" }}
    />
  );
}

export function enjoymentFactor(age: number, goGoEnd = 75, floor = 0.3, taperEnd = 90): number {
  if (age <= goGoEnd) return 1;
  if (age >= taperEnd) return floor;
  return 1 - ((age - goGoEnd) / (taperEnd - goGoEnd)) * (1 - floor);
}

export function discretionaryPlanSeries(scenario: Scenario, ages: number[]): number[] {
  return ages.map((age) => (scenario.expense_streams ?? []).reduce((sum, stream) =>
    sum + (!stream.essential
      && (stream.start_age == null || stream.start_age <= age)
      && (stream.end_age == null || stream.end_age >= age) ? stream.annual : 0), 0));
}

export const FulfillmentChart = React.memo(function FulfillmentChart(props: {
  result: SimulateResult; axisMode: "age" | "year"; retirementAge: number;
  birthYear?: number; goGoEnd?: number; floor?: number; height?: number;
  discretionarySpend?: number[];
}) {
  const goGoEnd = props.goGoEnd ?? 75;
  const floor = props.floor ?? 0.3;
  const ages = props.result.ages;
  const x = props.axisMode === "age" ? [...ages] : [...props.result.years];
  const spend = props.result.expenses_median_real;
  const discretionary = props.discretionarySpend ?? spend;
  const weighted = discretionary.map((v, i) => v * enjoymentFactor(ages[i], goGoEnd, floor));
  const retire = lifeStageMarkers(props.axisMode, props.birthYear,
    [{ age: props.retirementAge, label: "Retire", color: "#d29922" }], props.result.ages[0]);
  return (
    <SeriesChart x={x} axisMode={props.axisMode} yFormat="money" legend height={props.height}
      series={[
        { name: "Planned Spending", values: spend, color: ACCENT, fill: true },
        { name: "Extras, Counted By Enjoyment", values: weighted, color: "#f0883e" },
      ]}
      markers={retire}
      title="" />
  );
});

export const SpendingDepthChart = React.memo(function SpendingDepthChart(props: {
  result: SimulateResult; axisMode: "age" | "year"; retirementAge: number;
  floor: number; cap: number; birthYear?: number;
}) {
  const x = props.axisMode === "age" ? [...props.result.ages] : [...props.result.years];
  const refs = [{ value: 1, label: "Plan (100%)", color: "#8b949e" }];
  if (props.floor > 0) refs.push({ value: props.floor, label: "Floor", color: "#8b949e" });
  if (props.cap > 1) refs.push({ value: props.cap, label: "Cap", color: "#8b949e" });
  const markers = lifeStageMarkers(props.axisMode, props.birthYear,
    [{ age: props.retirementAge, label: "Retire", color: "#d29922" }], props.result.ages[0]);
  const shapes: Partial<Shape>[] = [...markers.shapes];
  const annotations: any[] = [...markers.annotations];
  for (const r of refs) {
    shapes.push({ type: "line", xref: "paper", x0: 0, x1: 1, y0: r.value, y1: r.value,
      line: { color: r.color, width: 1, dash: "dot" } });
    annotations.push({ xref: "paper", x: 0, y: r.value, xanchor: "left", yanchor: "bottom",
      showarrow: false, text: r.label, font: { color: r.color, size: 10 } });
  }
  const fan = props.result.spending_mult_fan;
  // Matching-percentile funded spending in today's $, so the tooltip can show the
  // dollar lifestyle beside the "% of plan" at each percentile.
  const dollars = props.result.expenses_fan_real;
  const tip = (label: string, key: "p10" | "p25" | "p50") =>
    dollars?.[key]
      ? `${label}: %{y:.0%} · %{customdata:$,.0f}<extra></extra>`
      : `${label}: %{y:.0%}<extra></extra>`;
  // Realized spending is bounded above by the plan/cap, so the only story is the
  // DOWNSIDE — how far the bad paths cut. Show the median and the percentiles at or
  // below it (not a symmetric fan), which is what "how low can it go" actually asks.
  if (fan && fan.p50) {
    const data: Data[] = [
      // faint shading of the whole downside zone (10th pct up to the median)
      { x, y: fan.p10, type: "scatter", mode: "lines", line: { width: 0 },
        hoverinfo: "skip", showlegend: false },
      { x, y: fan.p50, type: "scatter", mode: "lines", fill: "tonexty",
        fillcolor: ACCENT + "10", line: { width: 0 }, hoverinfo: "skip", showlegend: false },
      { x, y: fan.p10, type: "scatter", mode: "lines", name: "Worst 10%",
        line: { color: "#ff7b72", width: 1.5, dash: "dashdot" },
        customdata: dollars?.p10, hovertemplate: tip("Worst 10%", "p10") },
      { x, y: fan.p25, type: "scatter", mode: "lines", name: "Worst 25%",
        line: { color: "#f0883e", width: 1.5, dash: "dash" },
        customdata: dollars?.p25, hovertemplate: tip("Worst 25%", "p25") },
      { x, y: fan.p50, type: "scatter", mode: "lines", name: "Typical",
        line: { color: ACCENT, width: 2 },
        customdata: dollars?.p50, hovertemplate: tip("Typical", "p50") },
    ];
    return (
      <Plot
        data={data}
        layout={{
          ...baseLayout, height: 320, hovermode: "x unified",
          shapes, annotations: annotations as Layout["annotations"],
          yaxis: { ...baseLayout.yaxis, tickformat: ".0%",
            range: [0, Math.max(1, props.cap) * 1.02], autorange: false },
          xaxis: baseLayout.xaxis,
        }}
        config={config}
        style={{ width: "100%" }}
      />
    );
  }
  return (
    <SeriesChart x={x} axisMode={props.axisMode} yFormat="percent"
      series={[{ name: "Extras Against The Plan", values: props.result.spending_mult_median, color: ACCENT, fill: true }]}
      refLines={refs} markers={markers} title="" />
  );
});

export const SpendingPreviewChart = React.memo(function SpendingPreviewChart(props: {
  result: SimulateResult; axisMode: "age" | "year";
  retirementAge: number; birthYear?: number; height?: number;
}) {
  const fan = props.result.expenses_fan_real;
  if (!fan || !fan.p50) return null;
  const x = props.axisMode === "age" ? [...props.result.ages] : [...props.result.years];
  const markers = lifeStageMarkers(props.axisMode, props.birthYear,
    [{ age: props.retirementAge, label: "Retire", color: "#d29922" }], props.result.ages[0]);
  const data: Data[] = [
    // faint shading of the downside zone (1-in-4 bad case, p25, up to the median)
    { x, y: fan.p25, type: "scatter", mode: "lines", line: { width: 0 },
      hoverinfo: "skip", showlegend: false },
    { x, y: fan.p50, type: "scatter", mode: "lines", fill: "tonexty",
      fillcolor: ACCENT + "12", line: { width: 0 }, hoverinfo: "skip", showlegend: false },
    { x, y: fan.p25, type: "scatter", mode: "lines", name: "Worst 25%",
      line: { color: "#ff7b72", width: 1.5, dash: "dash" },
      hovertemplate: "Worst 25%: %{y:$,.0f}<extra></extra>" },
    { x, y: fan.p50, type: "scatter", mode: "lines", name: "Typical",
      line: { color: ACCENT, width: 2 },
      hovertemplate: "Typical: %{y:$,.0f}<extra></extra>" },
  ];
  return (
    <Plot
      data={data}
      layout={{
        ...baseLayout, height: props.height ?? 220, hovermode: "x unified",
        showlegend: true, legend: { ...baseLayout.legend, orientation: "h", x: 0, y: 1.02, yanchor: "bottom" }, margin: { l: 58, r: 16, t: 34, b: 36 },
        shapes: markers.shapes, annotations: markers.annotations as Layout["annotations"],
        yaxis: { ...baseLayout.yaxis, tickformat: "$.2~s", rangemode: "tozero" },
        xaxis: baseLayout.xaxis,
      }}
      config={config}
      style={{ width: "100%" }}
    />
  );
});

export const HealthcareCostChart = React.memo(function HealthcareCostChart(props: {
  result: SimulateResult; axisMode: "age" | "year"; retirementAge: number;
  coverageStartAge?: number; coverageEndAge?: number; birthYear?: number; height?: number;
}) {
  const x = props.axisMode === "age" ? [...props.result.ages] : [...props.result.years];
  const net = props.result.healthcare?.net_cost_real ?? [];
  const sub = props.result.healthcare?.subsidy_real ?? [];
  const series: { name: string; values: number[]; color: string; fill?: boolean }[] = [];
  if (net.some((v) => v > 1))
    series.push({ name: "Insurance After Subsidy", values: net, color: "#bc8cff", fill: true });
  if (sub.some((v) => v > 1))
    series.push({ name: "ACA Subsidy", values: sub, color: "#3fb950", fill: false });
  const marks: LifeMark[] = [{ age: props.retirementAge, label: "Retire", color: "#d29922" }];
  if (props.coverageStartAge && props.coverageStartAge > props.retirementAge)
    marks.push({ age: props.coverageStartAge, label: `ACA ${props.coverageStartAge}`, color: "#3fb950" });
  if (props.coverageEndAge)
    marks.push({ age: props.coverageEndAge, label: `Medicare ${props.coverageEndAge}`, color: "#bc8cff" });
  return (
    <SeriesChart x={x} axisMode={props.axisMode} yFormat="money" legend height={props.height}
      series={series}
      markers={lifeStageMarkers(props.axisMode, props.birthYear, marks, props.result.ages[0])}
      title="" />
  );
});
