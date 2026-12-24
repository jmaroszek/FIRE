// Spending: actuals vs plan, preview, depth, fulfillment, healthcare cost.
import { tint } from "../../theme";
import React from "react";
import type { Data, Layout } from "plotly.js";
import type { Scenario, SimulateResult } from "../../types";
import {
  ACCENT, Plot, baseLayout, config, levelMark, lifeStageMarkers, type LifeMark,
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
          line: { color: "var(--mark-words)", width: 1.5, dash: "dash" } }] : [],
        annotations: props.planned > 0 ? [{ xref: "paper", x: 1, y: props.planned, xanchor: "right", yanchor: "bottom",
          showarrow: false, text: "In Your Plan Now", font: { color: "var(--mark-words)", size: 11 } }] as Layout["annotations"] : [],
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

/** Extras as planned, and the part of them that you get to enjoy in full. */
export const FulfillmentChart = React.memo(function FulfillmentChart(props: {
  x: number[]; planned: number[]; enjoyed: number[]; height?: number;
}) {
  const layer = (name: string, y: number[], line: string, fill: string): Data => ({
    x: props.x, y, type: "scatter", mode: "lines", name, fill: "tozeroy",
    line: { color: line, width: 1.5 }, fillcolor: fill, hovertemplate: `${name} %{y:$,.0f}<extra></extra>`,
  } as Data);
  return (
    <Plot
      data={[layer("Extras", props.planned, tint("var(--mark-words)", 53), tint("var(--mark-words)", 13)), layer("Worth to you", props.enjoyed, ACCENT, tint(ACCENT, 30))]}
      layout={{
        ...baseLayout, height: props.height ?? 220, hovermode: "x unified", showlegend: false, margin: { ...baseLayout.margin, t: 10 },
        yaxis: { ...baseLayout.yaxis, tickformat: "$.3~s", nticks: 4, rangemode: "tozero" },
       
      }}
      config={config}
      style={{ width: "100%" }}
    />
  );
});

/** Spending on extras against the plan, from retirement on: a typical future and a bad one. */
export const SpendingDepthChart = React.memo(function SpendingDepthChart(props: {
  result: SimulateResult; axisMode: "age" | "year"; retirementAge: number;
  floor: number; cap: number; birthYear?: number;
}) {
  const { result } = props;
  // before retirement the plan is always followed, so there is nothing to show
  const start = Math.max(result.ages.findIndex((a) => a >= props.retirementAge), 0);
  const from = <T,>(values: T[] | undefined) => values?.slice(start);
  const x = from(props.axisMode === "age" ? result.ages : result.years)!;
  const typical = from(result.spending_mult_fan?.p50 ?? result.spending_mult_median)!;
  const bad = from(result.spending_mult_fan?.p10);
  const money = result.expenses_fan_real;
  const line = (name: string, y: number[], color: string, dollars: number[] | undefined, fill?: string): Data => ({
    x, y, type: "scatter", mode: "lines", name, line: { color, width: 2 },
    ...(fill ? { fill: "tonexty", fillcolor: fill } : {}), customdata: dollars,
    hovertemplate: `${name} %{y:.0%}${dollars ? ", %{customdata:$,.0f} in all" : ""}<extra></extra>`,
  } as Data);
  const limits = [levelMark(1, "Your plan"), ...(props.floor > 0 ? [levelMark(props.floor, "Lowest you allow")] : []),
    ...(props.cap > 1 ? [levelMark(props.cap, "Highest you allow")] : [])];
  return (
    <Plot
      data={[...(bad ? [line("Worst tenth", bad, "var(--series-2)", from(money?.p10))] : []), line("Typical", typical, ACCENT, from(money?.p50), tint(ACCENT, 8))]}
      layout={{
        ...baseLayout, height: 280, hovermode: "x unified", legend: { traceorder: "reversed" },
        xaxis: { ...baseLayout.xaxis, range: [x[0] - x.length * 0.015, x[x.length - 1]] }, margin: { ...baseLayout.margin, t: 14 },
        shapes: limits.map((l) => l.shape), annotations: limits.map((l) => ({ ...l.annotation, x: 1, xanchor: "right", yanchor: "top" })) as Layout["annotations"],
        yaxis: { ...baseLayout.yaxis, tickformat: ".0%", showgrid: false, range: [0, Math.max(1, props.cap) * 1.05], nticks: 5 },
       
      }}
      config={config}
      style={{ width: "100%" }}
    />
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
    [{ age: props.retirementAge, label: "Retire" }], props.result.ages[0]);
  const data: Data[] = [
    // faint shading of the downside zone (1-in-4 bad case, p25, up to the median)
    { x, y: fan.p25, type: "scatter", mode: "lines", line: { width: 0 },
      hoverinfo: "skip", showlegend: false },
    { x, y: fan.p50, type: "scatter", mode: "lines", fill: "tonexty",
      fillcolor: tint(ACCENT, 9), line: { width: 0 }, hoverinfo: "skip", showlegend: false },
    { x, y: fan.p25, type: "scatter", mode: "lines", name: "Worst 25%",
      line: { color: "var(--bad)", width: 1.5, dash: "dash" },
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
        showlegend: true, legend: { ...baseLayout.legend, orientation: "h", x: 0, y: 1.02, yanchor: "bottom" },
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
  name: string; coverageEndAge?: number; birthYear?: number; height?: number;
}) {
  const x = props.axisMode === "age" ? [...props.result.ages] : [...props.result.years];
  const net = props.result.healthcare?.net_cost_real ?? [];
  const sub = props.result.healthcare?.subsidy_real ?? [];
  const series: { name: string; values: number[]; color: string; fill?: boolean }[] = [];
  if (net.some((v) => v > 1))
    series.push({ name: props.name, values: net, color: "var(--series-4)", fill: true });
  if (sub.some((v) => v > 1))
    series.push({ name: "ACA Subsidy", values: sub, color: "var(--series-1)", fill: false });
  const marks: LifeMark[] = [{ age: props.retirementAge, label: "Retire" }];
  if (props.coverageEndAge)
    marks.push({ age: props.coverageEndAge, label: `Medicare ${props.coverageEndAge}` });
  return (
    <SeriesChart x={x} axisMode={props.axisMode} yFormat="money" legend steps height={props.height}
      series={series}
      markers={lifeStageMarkers(props.axisMode, props.birthYear, marks, props.result.ages[0])}
      title="" />
  );
});
