// What can be reached without a penalty before 59½, as a range of outcomes.
import React from "react";
import type { Data, Layout, Shape } from "plotly.js";
import type {
  SimulateResult,
} from "../../types";
import { PENALTY_FREE_AGE } from "../../constants";
import { Plot, baseLayout, config } from "../chartShared";


export const AccessibilityFanChart = React.memo(function AccessibilityFanChart(props: {
  result: SimulateResult; axisMode: "age" | "year";
  retirementMarker?: number | null; retirementAge?: number | null;
  birthYear?: number; height?: number;
}) {
  const rawFan = props.result.accessibility_fan;
  const ages = props.result.ages;
  const xRaw = props.axisMode === "age" ? [...ages] : [...props.result.years];
  if (!rawFan || !rawFan.p50) return <p className="hint">Simulation pending…</p>;

  // Clip every series at age 60. The bridge ends at 59½; once traditional
  // unlocks at 60 the lines shoot up, and even with the x-axis capped Plotly
  // would draw the 59→60 segment rising into view as a spike at the right edge.
  // Dropping the age-60+ points removes that segment entirely.
  const cut = ages.findIndex((a) => a >= PENALTY_FREE_AGE);
  const end = cut === -1 ? ages.length : cut;
  const x = xRaw.slice(0, end);
  const fan: Record<string, number[]> = {};
  for (const k of Object.keys(rawFan)) fan[k] = (rawFan as any)[k].slice(0, end);

  // Focus the view on the bridge era. After 59½ the traditional pool unlocks and
  // decades of compounding blow the y-scale into the tens of millions, burying the
  // bridge detail this chart exists to show — so cap both axes a few years past 60.
  let xRange: [number, number] | undefined;
  let yRange: [number, number] | undefined;
  if (props.retirementAge != null) {
    const ra = props.retirementAge;
    const off = props.axisMode === "age" ? 0 : (props.birthYear ?? 0);
    // The chart ends at the 59½ marker (data is already clipped before age 60),
    // so the unlock spike never enters the view.
    xRange = [ra - 3 + off, 59.5 + off];
    // scale to the pre-60 (penalty-locked) era only.
    let ymax = 0;
    for (let i = 0; i < end; i++) {
      if (ages[i] >= ra - 1 && ages[i] < 60) ymax = Math.max(ymax, fan.p90[i] ?? 0);
    }
    if (ymax > 0) yRange = [0, ymax * 1.12];
  }

  const band = (lo: string, hi: string, color: string, label: string): Data[] => [
    { x, y: fan[lo], type: "scatter", mode: "lines",
      line: { width: 0 }, hoverinfo: "skip", showlegend: false },
    { x, y: fan[hi], type: "scatter", mode: "lines", fill: "tonexty",
      fillcolor: color, line: { width: 0 }, name: label, hoverinfo: "skip" },
  ];
  // Invisible (width-0) lines purely to surface a value in the unified hover for
  // the band-boundary percentiles that have no drawn line of their own. Plotly
  // orders x-unified entries top-to-bottom by y position, so 90 lands at the top
  // and 10 at the bottom automatically.
  const hoverOnly = (key: string, name: string): Data => ({
    x, y: fan[key], type: "scatter", mode: "lines", name,
    line: { width: 0 }, showlegend: false, hovertemplate: "%{y:$,.0f}",
  });
  // Order matters: Plotly lists x-unified hover entries in REVERSE trace order
  // (last trace on top), so add low→high to get 90th at the top, 10th at bottom.
  const data: Data[] = [
    ...band("p10", "p90", "rgba(63,185,80,0.10)", "10–90%"),
    ...band("p25", "p75", "rgba(63,185,80,0.22)", "25–75%"),
    { x, y: fan.p10, type: "scatter", mode: "lines", name: "Worst 10%",
      line: { color: "#ff7b72", width: 1.5, dash: "dot" }, hovertemplate: "%{y:$,.0f}" },
    hoverOnly("p25", "25th"),
    { x, y: fan.p50, type: "scatter", mode: "lines", name: "Typical",
      line: { color: "#3fb950", width: 2.5 }, hovertemplate: "%{y:$,.0f}" },
    hoverOnly("p75", "75th"),
    hoverOnly("p90", "90th"),
  ];

  const shapes: Partial<Shape>[] = [];
  const annotations: Partial<Layout["annotations"][number]>[] = [];
  // The x-axis already ends at 59½ (data is clipped before 60), so a dashed
  // guide there would just sit on the edge — omit it.
  if (props.retirementMarker != null) {
    shapes.push({ type: "line", x0: props.retirementMarker, x1: props.retirementMarker,
      y0: 0, y1: 1, yref: "paper", line: { color: "#8b949e", width: 1.5, dash: "dash" } });
    annotations.push({ x: props.retirementMarker, y: 1, yref: "paper",
      text: `Retire ${props.retirementMarker}`, showarrow: false,
      yanchor: "bottom", font: { color: "#8b949e", size: 11 } });
  }
  return (
    <Plot
      data={data}
      layout={{
        ...baseLayout, height: props.height ?? 340, hovermode: "x unified",
        shapes, annotations: annotations as Layout["annotations"],
        yaxis: {
          ...baseLayout.yaxis, tickformat: "$.3~s",
          ...(yRange ? { range: yRange, autorange: false } : { rangemode: "tozero" }),
        },
        xaxis: {
          ...baseLayout.xaxis,
          ...(xRange ? { range: xRange } : {}),
        },
      }}
      config={config}
      style={{ width: "100%" }}
    />
  );
});
