// Shared chart shapes: lines over time, and a fan of possible futures.
import React from "react";
import type { Data, Layout, Shape } from "plotly.js";
import type { FanSeries } from "../../types";
import { tint } from "../../theme";
import { ACCENT, Plot, baseLayout, config, levelMark, yHover, yTick, type YFmt } from "../chartShared";

interface Marks { shapes: Partial<Shape>[]; annotations: any[] }
interface RefLine { value: number; label: string }

function withLevels(marks: Marks | undefined, levels: RefLine[] | undefined): Marks {
  const drawn = (levels ?? []).map((r) => levelMark(r.value, r.label));
  return {
    shapes: [...(marks?.shapes ?? []), ...drawn.map((d) => d.shape)],
    annotations: [...(marks?.annotations ?? []), ...drawn.map((d) => d.annotation)],
  };
}

const yAxis = (format: YFmt): Partial<Layout["yaxis"]> => ({
  ...baseLayout.yaxis, tickformat: yTick(format), ticksuffix: format === "multiplier" ? "×" : undefined,
});

/** Whether each line can carry its own name at its right end: a few short names, and ends
 *  far enough apart to read. Otherwise the chart gets a key. */
export function namesFit(series: { name: string; values: number[] }[]): boolean {
  if (series.length < 2 || series.length > 4 || series.some((s) => s.name.length > 18 || !s.values.length)) return false;
  const all = series.flatMap((s) => s.values).filter(Number.isFinite);
  const span = Math.max(...all) - Math.min(0, ...all);
  const ends = series.map((s) => s.values[s.values.length - 1]).sort((a, b) => a - b);
  return span > 0 && ends.every((v, i) => Number.isFinite(v) && (i === 0 || (v - ends[i - 1]) / span > 0.09));
}

export const SeriesChart = React.memo(function SeriesChart(props: {
  x: number[]; axisMode: "age" | "year"; yFormat: YFmt; title?: string;
  series: { name: string; values: number[]; color: string; fill?: boolean }[];
  markers?: Marks; refLines?: RefLine[];
  height?: number; /** Hold each value for its whole year. */ steps?: boolean; legend?: boolean;
}) {
  const data: Data[] = props.series.map((s) => ({
    x: props.x, y: s.values, type: "scatter", mode: "lines", name: s.name,
    line: { color: s.color, width: 2, shape: props.steps ? "hvh" : "linear" },
    fill: s.fill ? "tozeroy" : undefined,
    fillcolor: s.fill ? tint(s.color, 14) : undefined,
    hovertemplate: `${s.name}: ${yHover(props.yFormat)}<extra></extra>`,
  } as Data));
  const { shapes, annotations } = withLevels(props.markers, props.refLines);
  const named = props.legend !== false && namesFit(props.series);
  if (named) {
    for (const s of props.series) {
      annotations.push({
        xref: "paper", x: 1, xshift: 8, y: s.values[s.values.length - 1], xanchor: "left", yanchor: "middle",
        showarrow: false, text: s.name, font: { color: "var(--fg)", size: 12.5 },
      });
    }
  }
  const longest = Math.max(...props.series.map((s) => s.name.length));
  // With nothing to show, a money axis would count in thousandths of a dollar.
  const empty = props.yFormat === "money" && props.series.every((s) => s.values.every((v) => Math.abs(v) < 1));
  return (
    <Plot
      data={data}
      layout={{
        ...baseLayout, height: props.height ?? 300, hovermode: "x unified",
        showlegend: !named && (props.legend ?? props.series.length > 1),
        ...(named ? { margin: { ...baseLayout.margin, r: 22 + longest * 7 } } : {}),
        shapes, annotations: annotations as Layout["annotations"],
        yaxis: { ...yAxis(props.yFormat), rangemode: "tozero", ...(empty ? { range: [0, 1000] } : {}) },
      }}
      config={config}
      style={{ width: "100%" }}
    />
  );
});

export const PercentileFanChart = React.memo(function PercentileFanChart(props: {
  x: number[]; fan: FanSeries; axisMode: "age" | "year"; yFormat: YFmt; title?: string;
  color?: string; markers?: Marks; refLines?: RefLine[]; height?: number;
  yRange?: [number, number];
  /** Drop the wide outer (5–95%) band — keeps the y-axis tight on the bulk of paths. */
  showOuterBand?: boolean;
}) {
  const c = props.color ?? ACCENT;
  const band = (lo: string, hi: string, percent: number, label: string): Data[] => [
    { x: props.x, y: props.fan[lo], type: "scatter", mode: "lines",
      line: { width: 0 }, hoverinfo: "skip", showlegend: false },
    { x: props.x, y: props.fan[hi], type: "scatter", mode: "lines", fill: "tonexty",
      fillcolor: tint(c, percent), line: { width: 0 }, name: label, hoverinfo: "skip" },
  ];
  const data: Data[] = [
    ...(props.showOuterBand === false ? [] : band("p5", "p95", 13, "9 in 10 futures")),
    ...band("p25", "p75", 28, "Half of futures"),
    { x: props.x, y: props.fan.p50, type: "scatter", mode: "lines", name: "Typical",
      line: { color: c, width: 2 }, hovertemplate: `${yHover(props.yFormat)}<extra></extra>` },
  ];
  const { shapes, annotations } = withLevels(props.markers, props.refLines);
  return (
    <Plot
      data={data}
      layout={{
        ...baseLayout, height: props.height ?? 300, showlegend: true, hovermode: "x",
        legend: { traceorder: "reversed" },
        shapes, annotations: annotations as Layout["annotations"],
        yaxis: { ...yAxis(props.yFormat), ...(props.yRange ? { range: props.yRange, autorange: false } : {}) },
      }}
      config={config}
      style={{ width: "100%" }}
    />
  );
});
