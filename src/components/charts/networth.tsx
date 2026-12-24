// Retirement-age decision charts.
import React from "react";
import type { Data, Layout, Shape } from "plotly.js";
import type { SweepResult } from "../../types";
import { tint } from "../../theme";
import { Plot, baseLayout, config } from "../chartShared";

export const SweepChart = React.memo(function SweepChart(props: {
  sweep: SweepResult; axisMode: "age" | "year";
  birthYear: number; height?: number;
}) {
  const ages = Object.keys(props.sweep.sweep).map(Number).sort((a, b) => a - b);
  const x = props.axisMode === "age" ? ages : ages.map((a) => a + props.birthYear);
  const y = ages.map((a) => props.sweep.sweep[String(a)]);
  return (
    <Plot
      data={[
        { x, y, type: "scatter", mode: "lines+markers", name: "Success probability",
          line: { color: "var(--series-1)", width: 2.5 },
          hovertemplate: "%{x}: %{y:.1%}<extra></extra>" },
      ]}
      layout={{
        ...baseLayout,
        height: props.height ?? 320,
        // pad below 0 / above 1 so markers at the extremes aren't clipped
        yaxis: { ...baseLayout.yaxis, tickformat: ".0%", range: [-0.05, 1.05] },
        xaxis: { ...baseLayout.xaxis, title: { text: props.axisMode === "age" ? "Retirement Age" : "Retirement Year" } },
        shapes: [{
          type: "line", x0: x[0], x1: x[x.length - 1],
          y0: props.sweep.threshold, y1: props.sweep.threshold,
          line: { color: "var(--mark-words)", width: 1, dash: "dot" },
        }],
        showlegend: false,
      }}
      config={config}
      style={{ width: "100%" }}
    />
  );
});

export const FrontierChart = React.memo(function FrontierChart(props: {
  sweep: SweepResult; axisMode: "age" | "year"; birthYear: number;
  retirementMarker?: number | null; height?: number;
  // when given, the estate hover also reads as "≈N yr of spending unspent"
  annualExpenses?: number | null;
}) {
  const e50 = props.sweep.estate_p50;
  if (!e50)
    return <SweepChart sweep={props.sweep} axisMode={props.axisMode}
      birthYear={props.birthYear} height={props.height} />;
  const ages = Object.keys(props.sweep.sweep).map(Number).sort((a, b) => a - b);
  const x = props.axisMode === "age" ? ages : ages.map((a) => a + props.birthYear);
  const success = ages.map((a) => props.sweep.sweep[String(a)]);
  const estate = ages.map((a) => e50[String(a)]);
  const lo = ages.map((a) => props.sweep.estate_p25?.[String(a)] ?? e50[String(a)]);
  const hi = ages.map((a) => props.sweep.estate_p75?.[String(a)] ?? e50[String(a)]);
  const ae = props.annualExpenses && props.annualExpenses > 0 ? props.annualExpenses : null;
  const estateTrace: Data = ae
    ? { x, y: estate, yaxis: "y2", type: "scatter", mode: "lines+markers",
        name: "Typical Amount Left", line: { color: "var(--series-2)", width: 2.5 },
        customdata: estate.map((e) => e / ae),
        hovertemplate: "%{x}: %{y:$,.3s} (≈%{customdata:.0f} yr unspent)<extra></extra>" }
    : { x, y: estate, yaxis: "y2", type: "scatter", mode: "lines+markers",
        name: "Typical Amount Left", line: { color: "var(--series-2)", width: 2.5 },
        hovertemplate: "%{x}: %{y:$,.3s}<extra></extra>" };
  const data: Data[] = [
    { x, y: lo, yaxis: "y2", type: "scatter", mode: "lines", line: { width: 0 },
      hoverinfo: "skip", showlegend: false },
    { x, y: hi, yaxis: "y2", type: "scatter", mode: "lines", fill: "tonexty",
      fillcolor: tint("var(--series-2)", 15), line: { width: 0 }, name: "Left Over, Half Of Futures",
      hoverinfo: "skip" },
    estateTrace,
    { x, y: success, yaxis: "y1", type: "scatter", mode: "lines+markers",
      name: "Success", line: { color: "var(--series-1)", width: 2.5 },
      hovertemplate: "%{x}: %{y:.1%}<extra></extra>" },
  ];
  const shapes: Partial<Shape>[] = [{
    type: "line", xref: "x", x0: x[0], x1: x[x.length - 1],
    y0: props.sweep.threshold, y1: props.sweep.threshold, yref: "y",
    line: { color: "var(--series-1)", width: 1, dash: "dot" },
  }];
  const annotations: any[] = [{
    x: x[0], y: props.sweep.threshold, yref: "y", xanchor: "left", yanchor: "bottom",
    showarrow: false, text: `${Math.round(props.sweep.threshold * 100)}% target`,
    font: { color: "var(--series-1)", size: 10 },
  }];
  return (
    <Plot
      data={data}
      layout={{
        ...baseLayout, height: props.height ?? 360, hovermode: "x unified",
        margin: { ...baseLayout.margin, r: 64 },  // room for the right-axis title + ticks
        shapes, annotations: annotations as Layout["annotations"],
        yaxis: { ...baseLayout.yaxis, tickformat: ".0%", range: [-0.02, 1.05], automargin: true,
          title: { text: "Success", font: { color: "var(--series-1)" } } },
        yaxis2: { tickformat: "$.3~s", overlaying: "y", side: "right", rangemode: "tozero",
          gridcolor: "transparent", automargin: true,
          title: { text: "Left Over", font: { color: "var(--series-2)" }, standoff: 8 } },
        xaxis: { ...baseLayout.xaxis,
          title: { text: props.axisMode === "age" ? "Retirement Age" : "Retirement Year" } },
      }}
      config={config}
      style={{ width: "100%" }}
    />
  );
});

export const SweepGainChart = React.memo(function SweepGainChart(props: {
  sweep: SweepResult; axisMode: "age" | "year"; birthYear: number; height?: number;
}) {
  const ages = Object.keys(props.sweep.sweep).map(Number).sort((a, b) => a - b);
  const x = props.axisMode === "age" ? ages : ages.map((a) => a + props.birthYear);
  const success = ages.map((a) => props.sweep.sweep[String(a)]);
  const gain = success.map((s, i) => (i === 0 ? 0 : s - success[i - 1]));
  const data: Data[] = [
    { x, y: gain, type: "bar", name: "Gain From One More Year",
      marker: { color: tint("var(--series-1)", 50) },
      hovertemplate: "+%{y:.1%} vs prior age<extra></extra>" },
    { x, y: success, type: "scatter", mode: "lines+markers", name: "Success",
      line: { color: "var(--series-1)", width: 2.5 }, hovertemplate: "%{x}: %{y:.1%}<extra></extra>" },
  ];
  const shapes: Partial<Shape>[] = [{
    type: "line", xref: "x", x0: x[0], x1: x[x.length - 1],
    y0: props.sweep.threshold, y1: props.sweep.threshold, yref: "y",
    line: { color: "var(--series-1)", width: 1, dash: "dot" },
  }];
  // Earliest retirement age that clears (and stays above) the success threshold.
  const annotations: any[] = [];
  const crossIdx = success.findIndex((sv) => sv >= props.sweep.threshold);
  if (crossIdx >= 0) {
    shapes.push({ type: "line", x0: x[crossIdx], x1: x[crossIdx], y0: 0, y1: 1, yref: "paper",
      line: { color: "var(--mark)", width: 1 } });
    annotations.push({ x: x[crossIdx], y: 1, yref: "paper", yanchor: "bottom", xanchor: "left",
      showarrow: false, text: "Earliest safe", font: { color: "var(--series-1)", size: 10 } });
  }
  return (
    <Plot
      data={data}
      layout={{
        ...baseLayout, height: props.height ?? 340, hovermode: "x unified",
        shapes, annotations: annotations as Layout["annotations"],
        yaxis: { ...baseLayout.yaxis, tickformat: ".0%", range: [-0.02, 1.05], automargin: true },
        xaxis: { ...baseLayout.xaxis,
          title: { text: props.axisMode === "age" ? "Retirement Age" : "Retirement Year" } },
      }}
      config={config}
      style={{ width: "100%" }}
    />
  );
});
