// Penalty-free accessibility, account composition, and contribution/withdrawal flows.
import React from "react";
import type { Data, Layout, Shape } from "plotly.js";
import type {
  SimulateResult,
} from "../../types";
import { POOL_LABELS, SOURCE_LABELS } from "../../labels";
import { rmdStartAge } from "../../math";
import { PENALTY_FREE_AGE } from "../../constants";
import {
  CONTRIB_COLORS, CONTRIB_LABELS, FLOW_COLORS, POOL_COLORS, POOL_ORDER,
  Plot, SOURCE_COLORS, baseLayout, config, lifeStageMarkers, xValues, type LifeMark,
} from "../chartShared";


export const AccessibilityChart = React.memo(function AccessibilityChart(props: {
  result: SimulateResult; axisMode: "age" | "year";
  retirementMarker?: number | null; birthYear?: number; height?: number;
}) {
  const x = props.axisMode === "age" ? props.result.ages : props.result.years;
  const order = ["cash", "taxable", "roth_basis", "roth_matured_conversions",
                 "trad", "hsa", "roth_earnings"];
  const present = order.filter((src) => props.result.accessibility_real[src]);
  const data: Data[] = present.map((src) => ({
    x: [...x],
    y: props.result.accessibility_real[src],
    type: "scatter" as const,
    mode: "lines" as const,
    stackgroup: "one",
    name: SOURCE_LABELS[src as keyof typeof SOURCE_LABELS] ?? src,
    line: { width: 0.5, color: SOURCE_COLORS[src] },
    fillcolor: SOURCE_COLORS[src] + "66",
    hovertemplate: "%{y:$,.0f}",
  }));
  // Transparent overlay so unified hover gets a "Total" row summing every
  // source at that year; sits atop the stack and draws nothing.
  const totals = [...x].map((_, i) =>
    present.reduce((sum, src) => sum + (props.result.accessibility_real[src][i] ?? 0), 0));
  data.push({
    x: [...x], y: totals, type: "scatter", mode: "lines", name: "Total",
    line: { width: 0 }, showlegend: false,
    hovertemplate: "Total accessible: %{y:$,.0f}<extra></extra>",
  });

  // Frame the bridge window: from retirement to 59½, when traditional and Roth
  // earnings become penalty-free (the model's annual grain unlocks them at 60).
  const shapes: Partial<Shape>[] = [];
  const annotations: Partial<Layout["annotations"][number]>[] = [];
  const showPf = props.result.ages[0] < 59.5;
  const pf = props.axisMode === "age" ? 59.5 : (props.birthYear ?? 0) + 59.5;
  if (showPf) shapes.push({
    type: "line", x0: pf, x1: pf, y0: 0, y1: 1, yref: "paper",
    line: { color: "#f0883e", width: 1.5, dash: "dash" },
  });
  if (showPf) annotations.push({
    x: pf, y: 1, yref: "paper", text: "59½", showarrow: false,
    yanchor: "bottom", font: { color: "#f0883e", size: 11 },
  });
  if (props.retirementMarker != null) {
    shapes.push({
      type: "line", x0: props.retirementMarker, x1: props.retirementMarker,
      y0: 0, y1: 1, yref: "paper",
      line: { color: "#8b949e", width: 1.5, dash: "dash" },
    });
    annotations.push({
      x: props.retirementMarker, y: 1, yref: "paper",
      text: `Retire ${props.retirementMarker}`, showarrow: false,
      yanchor: "bottom", font: { color: "#8b949e", size: 11 },
    });
  }
  return (
    <Plot
      data={data}
      layout={{
        ...baseLayout,
        height: props.height ?? 400,
        hovermode: "x unified",
        shapes, annotations: annotations as Layout["annotations"],
        // Reverse the legend so it reads in withdrawal-policy order; the stack
        // order (set by trace order in `data`) is unchanged.
        legend: { ...baseLayout.legend, traceorder: "reversed" },
        yaxis: { ...baseLayout.yaxis, tickformat: "$.3~s" },
        xaxis: baseLayout.xaxis,
      }}
      config={config}
      style={{ width: "100%" }}
    />
  );
});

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
    x: x[last], y: fan(key)[last], text, xanchor: "left", xshift: 8, showarrow: false, font: { color, size: 12 },
  });
  const top = Math.max(...fan("p90"), 1);
  // two names closer than this would print over each other
  const apart = (key: string, other: string) => Math.abs(fan(key)[last] - fan(other)[last]) > top * 0.09;
  const marks = lifeStageMarkers(props.axisMode, props.birthYear, [{ age: props.retirementAge, label: "Retire", color: "#8b949e" }], ages[0]);
  return (
    <Plot
      data={[
        edge("p10", "Worst tenth"), edge("p90", "Best tenth", "#3fb95016"),
        edge("p25", "Worst quarter"), edge("p75", "Best quarter", "#3fb95026"),
        line("p10", "Worst tenth", "#ff7b72", 1.5), line("p50", "Typical", "#3fb950", 2.5),
      ].map((trace, i) => (i === 0 ? { ...trace, hoverinfo: "skip", hovertemplate: undefined } as Data : trace))}
      layout={{
        ...baseLayout, height: props.height ?? 300, hovermode: "x unified", showlegend: false,
        margin: { l: 52, r: 88, t: 24, b: 28 },
        shapes: marks.shapes,
        annotations: [...marks.annotations, named("p10", "Worst tenth", "#ff7b72"),
          ...(apart("p50", "p10") ? [named("p50", "Typical", "#3fb950")] : []),
          ...(apart("p90", "p50") ? [named("p90", "Best tenth", "#8b949e")] : [])] as Layout["annotations"],
        yaxis: { ...baseLayout.yaxis, tickformat: "$.3~s", nticks: 5, range: [0, top * 1.06] },
        xaxis: { ...baseLayout.xaxis, showgrid: false, dtick: x.length > 16 ? undefined : 1 },
      }}
      config={config}
      style={{ width: "100%" }}
    />
  );
});

export const AccountFlowsChart = React.memo(function AccountFlowsChart(props: {
  result: SimulateResult; axisMode: "age" | "year";
  retirementAge?: number; birthYear?: number; height?: number;
}) {
  const x = props.axisMode === "age" ? [...props.result.ages] : [...props.result.years];
  const inv = props.result.investing_real ?? {};
  const w = props.result.withdrawals_real ?? {};
  const wages = props.result.wages_median_real ?? [];
  const ssInc = props.result.ss_income_median_real ?? [];
  const inOrder = ["match", "trad", "roth", "hsa", "taxable", "cash"];
  const outOrder = ["cash", "taxable", "roth_basis", "roth_matured_conversions",
                    "trad", "hsa", "roth_earnings"];
  const cIn = inOrder.filter((k) => inv[k]?.some((v) => v > 1));
  const cOut = outOrder.filter((k) => w[k]?.some((v) => v > 1));
  const hasWork = wages.some((v) => v > 1);
  const hasSS = ssInc.some((v) => v > 1);
  if (!cIn.length && !cOut.length && !hasWork && !hasSS)
    return <p className="hint">No account flows yet.</p>;

  // With x-unified hover, plotly lists every trace at the hovered x — including
  // accounts sitting at $0 that year. Nulling those points (the bar is 0-height
  // anyway) drops just those rows, so each year's tooltip names only the accounts
  // with real activity. The account name rides in the hovertemplate body (the
  // colored swatch alone doesn't say which account it is).
  const data: Data[] = [];
  // One legend entry for each kind of account. Above the line is money in, below it money out.
  const named = new Set<string>();
  const legendOf = (k: string) => {
    const kind = k.startsWith("roth") ? "roth" : k;
    const first = !named.has(kind);
    named.add(kind);
    return { legendgroup: kind, showlegend: first, name: CONTRIB_LABELS[kind] ?? "Cash" };
  };
  cIn.forEach((k) => data.push({
    x, y: inv[k].map((v) => (v > 1 ? v : null)), type: "bar",
    ...legendOf(k),
    marker: { color: (CONTRIB_COLORS[k] ?? "#8b949e") + "cc" },
    hovertemplate: `Into ${CONTRIB_LABELS[k] ?? k} %{y:$,.0f}<extra></extra>`,
  } as Data));
  // a transparent marker carrying the year's total contributions — appears as a
  // "Total" row at the foot of the Contributions group in the unified tooltip.
  if (cIn.length) {
    const inTotal = x.map((_, t) => {
      const sum = cIn.reduce((a, k) => a + (inv[k]?.[t] ?? 0), 0);
      return sum > 1 ? sum : null;
    });
    data.push({
      x, y: inTotal, type: "scatter", mode: "markers", name: "Total Contributions",
      showlegend: false, marker: { color: "rgba(0,0,0,0)" },
      hovertemplate: "<b>Total In %{y:$,.0f}</b><extra></extra>",
    } as Data);
  }
  cOut.forEach((k) => data.push({
    x, y: w[k].map((v) => (v > 1 ? -v : null)), type: "bar",
    ...legendOf(k),
    marker: { color: (SOURCE_COLORS[k] ?? "#8b949e") + "cc" },
    customdata: w[k], hovertemplate: `From ${SOURCE_LABELS[k as keyof typeof SOURCE_LABELS] ?? k} %{customdata:$,.0f}<extra></extra>`,
  } as Data));
  if (cOut.length) {
    const outTotal = x.map((_, t) => {
      const sum = cOut.reduce((a, k) => a + (w[k]?.[t] ?? 0), 0);
      return sum > 1 ? sum : null;
    });
    data.push({
      x, y: outTotal.map((v) => (v == null ? null : -v)), type: "scatter", mode: "markers",
      name: "Total Withdrawals", showlegend: false,
      marker: { color: "rgba(0,0,0,0)" }, customdata: outTotal,
      hovertemplate: "<b>Total Out %{customdata:$,.0f}</b><extra></extra>",
    } as Data);
  }
  if (hasWork) data.push({
    x, y: wages.map((v) => (v > 1 ? v : null)), type: "scatter", mode: "lines",
    name: "Pay",
    line: { color: FLOW_COLORS.wages, width: 2 },
    hovertemplate: "Work income %{y:$,.0f}<extra></extra>",
  });
  if (hasSS) data.push({
    x, y: ssInc.map((v) => (v > 1 ? v : null)), type: "scatter", mode: "lines",
    name: "Social Security",
    line: { color: FLOW_COLORS.ss, width: 2, dash: "dot" },
    hovertemplate: "Social Security %{y:$,.0f}<extra></extra>",
  });

  const marks: LifeMark[] = [];
  if (props.retirementAge) marks.push({ age: props.retirementAge, label: "Retire", color: "#d29922" });
  const rmdAge = props.birthYear != null ? rmdStartAge(props.birthYear) : 75;
  if (props.result.ages.some((age) => age >= rmdAge))
    marks.push({ age: rmdAge, label: "Required Withdrawals", color: "#8b949e" });
  const lsm = lifeStageMarkers(props.axisMode, props.birthYear, marks, props.result.ages[0]);

  return (
    <Plot
      data={data}
      layout={{
        ...baseLayout, height: props.height ?? 420, hovermode: "x unified",
        barmode: "relative", bargap: 0.15,
        shapes: [
          { type: "line", xref: "paper", x0: 0, x1: 1, y0: 0, y1: 0,
            line: { color: "#6e7681", width: 1 } },
          ...lsm.shapes,
        ],
        annotations: [...lsm.annotations, ...([["Money In", 1, "top"], ["Money Out", 0, "bottom"]] as const).map(([text, y, yanchor]) => ({
          text, xref: "paper", yref: "paper", x: 0.995, y, xanchor: "right", yanchor, showarrow: false, font: { color: "#8b949e", size: 11 },
        }))] as Layout["annotations"],
        yaxis: { ...baseLayout.yaxis, tickformat: "$.3~s" },
        xaxis: { ...baseLayout.xaxis, range: [x[0] - 0.6, x[x.length - 1] + 0.6] },
      }}
      config={config}
      style={{ width: "100%" }}
    />
  );
});

export const WealthFlowsChart = React.memo(function WealthFlowsChart(props: {
  result: SimulateResult; axisMode: "age" | "year"; height?: number;
}) {
  const xPools = xValues(props.result, props.axisMode); // T+1 (carries "today")
  const pools = props.result.pool_medians_real ?? {};
  const poolKeys = POOL_ORDER.filter((k) => pools[k]?.some((v) => v > 1));
  const data: Data[] = poolKeys.map((k) => ({
    x: xPools, y: pools[k], type: "scatter" as const, mode: "lines" as const,
    stackgroup: "bal", name: POOL_LABELS[k],
    line: { width: 0.5, color: POOL_COLORS[k] }, fillcolor: POOL_COLORS[k] + "55",
    hovertemplate: "%{y:$,.0f}",
  }));
  return (
    <Plot
      data={data}
      layout={{
        ...baseLayout, height: props.height ?? 380, hovermode: "x unified",
        legend: { ...baseLayout.legend, traceorder: "reversed" },
        yaxis: { ...baseLayout.yaxis, tickformat: "$.3~s", rangemode: "tozero",
          title: { text: "Balance (Today's $)" } },
        xaxis: baseLayout.xaxis,
      }}
      config={config}
      style={{ width: "100%" }}
    />
  );
});
