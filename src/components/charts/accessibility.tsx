// What can be spent before 59½ without a penalty.
import React from "react";
import type { Data, Layout } from "plotly.js";
import type { SimulateResult } from "../../types";
import { PENALTY_FREE_AGE } from "../../constants";
import { tint } from "../../theme";
import { ACCENT, Plot, baseLayout, config, lifeStageMarkers } from "../chartShared";

/** Money that can be spent without a penalty in the years up to 59½. It stops at 59, because
 *  at 60 everything unlocks and the jump would flatten the years this chart is about. */
export const AccessibilityFanChart = React.memo(function AccessibilityFanChart(props: {
  result: SimulateResult; axisMode: "age" | "year"; retirementAge: number; birthYear: number; height?: number;
}) {
  const { ages, accessibility_fan: all } = props.result;
  if (!all?.p50) return <p className="hint">Simulation pending…</p>;
  const from = Math.max(ages.findIndex((a) => a >= props.retirementAge - 2), 0);
  const unlocked = ages.findIndex((a) => a >= PENALTY_FREE_AGE);
  const to = unlocked < 0 ? ages.length : unlocked;
  const x = ages.slice(from, to).map((a) => (props.axisMode === "age" ? a : a + props.birthYear));
  const fan = (key: string) => (all[key] ?? []).slice(from, to);
  const edge = (key: string, name: string, fill?: string): Data => ({
    x, y: fan(key), type: "scatter", mode: "lines", name, line: { width: 0 },
    ...(fill ? { fill: "tonexty", fillcolor: fill } : {}), hovertemplate: `${name} %{y:$,.3s}<extra></extra>`,
  } as Data);
  const line = (key: string, name: string, color: string, width: number): Data => ({
    x, y: fan(key), type: "scatter", mode: "lines", name, line: { color, width }, hovertemplate: `${name} %{y:$,.3s}<extra></extra>`,
  } as Data);
  const last = x.length - 1;
  const named = (key: string, text: string, color: string) => ({
    x: x[last], y: fan(key)[last], text, xanchor: "left", xshift: 8, showarrow: false, font: { color, size: 12.5 },
    ...(fan(key)[last] < top * 0.05 ? { yanchor: "bottom" } : {}), // clear of the axis
  });
  const top = Math.max(...fan("p90"), 1);
  // two names closer than this would print over each other
  const apart = (key: string, other: string) => Math.abs(fan(key)[last] - fan(other)[last]) > top * 0.09;
  const marks = lifeStageMarkers(props.axisMode, props.birthYear, [{ age: props.retirementAge, label: "Retire" }], ages[0]);
  return (
    <Plot
      data={[
        edge("p10", "Worst tenth"), edge("p90", "Best tenth", tint(ACCENT, 11)),
        edge("p25", "Worst quarter"), edge("p75", "Best quarter", tint(ACCENT, 20)),
        line("p10", "Worst tenth", "var(--series-2)", 1.5), line("p50", "Typical", ACCENT, 2.5),
      ].map((trace, i) => (i === 0 ? { ...trace, hoverinfo: "skip", hovertemplate: undefined } as Data : trace))}
      layout={{
        ...baseLayout, height: props.height ?? 300, hovermode: "x unified", showlegend: false,
        margin: { ...baseLayout.margin, r: 92 },
        shapes: marks.shapes,
        annotations: [...marks.annotations, named("p10", "Worst tenth", "var(--series-2)"),
          ...(apart("p50", "p10") ? [named("p50", "Typical", ACCENT)] : []),
          ...(apart("p90", "p50") ? [named("p90", "Best tenth", "var(--mark-words)")] : [])] as Layout["annotations"],
        yaxis: { ...baseLayout.yaxis, tickformat: "$.3~s", nticks: 5, range: [0, top * 1.06] },
        xaxis: { ...baseLayout.xaxis, dtick: x.length > 16 ? undefined : 1, range: [x[0] - x.length * 0.015, x[last]] },
      }}
      config={config}
      style={{ width: "100%" }}
    />
  );
});
