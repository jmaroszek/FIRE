// The charts on the Compare tab. Each draws one line per plan in that plan's color, names
// the lines where they end, and holds back the others when one plan is in focus.
import React, { useMemo } from "react";
import type { Data, Layout } from "plotly.js";
import type { CompareSlot } from "../../store";
import { isRetired, worthFan } from "../../stage";
import { pageColors, resolveColor, useTheme } from "../../theme";
import { Plot, baseLayout, config, levelMark, xValues, yTick, type YFmt } from "../chartShared";
import { spreadLabels } from "./spreadLabels";
import { discretionaryPlanSeries, enjoymentFactor } from "./spending";

export interface CompareChartProps {
  slots: CompareSlot[]; axisMode: "age" | "year"; focusId?: string | null; height?: number;
}

interface Line {
  slot: CompareSlot; x: number[]; y: number[];
  /** A point worth finding on the line, and the words beside it. */
  mark?: { x: number; y: number; text: string };
}

const NAME_LENGTH = 20;
const shortName = (name: string) => (name.length > NAME_LENGTH ? `${name.slice(0, NAME_LENGTH - 1).trim()}…` : name);
/** Plan names are typed by the user, and Plotly reads tags in its text. */
const plain = (text: string) => text.replace(/&/g, "&amp;").replace(/</g, "&lt;");

function LineChart({ lines, focusId, height = 360, y, x, target }: Pick<CompareChartProps, "focusId" | "height"> & {
  lines: Line[];
  y: { format: YFmt; range: [number, number] };
  x?: { range?: [number, number]; title?: string };
  target?: number | null;
}) {
  const theme = useTheme((t) => t.theme);
  // a color inside a label's own words is not reached by the chart's, so it is looked up here
  const colors = useMemo(() => pageColors(theme), [theme]);
  const strength = (slot: CompareSlot) => (!focusId || slot.id === focusId ? 1 : 0.18);
  const width = (slot: CompareSlot) => (slot.id === focusId ? 3 : 2.25);
  const longest = Math.max(0, ...lines.map((l) => shortName(l.slot.name).length));
  const margin = { l: 56, r: 36 + longest * 7, t: 16, b: x?.title ? 48 : 32 };
  const tall = height - margin.t - margin.b;
  const [low, high] = y.range;
  const down = (v: number) => ((high - v) / (high - low)) * tall;
  const ends = lines.map((l) => down(l.y[l.y.length - 1]));
  const labels = spreadLabels(ends, 18, tall);
  const data: Data[] = lines.map(({ slot, x: xs, y: ys }) => ({
    x: xs, y: ys, type: "scatter", mode: "lines", name: plain(shortName(slot.name)), opacity: strength(slot),
    line: { color: slot.color, width: width(slot) },
    hovertemplate: `${plain(shortName(slot.name))}  <b>%{y:${y.format === "money" ? "$,.3~s" : ".0%"}}</b><extra></extra>`,
  }) as Data);
  for (const { slot, mark } of lines) {
    if (mark) data.push({
      x: [mark.x], y: [mark.y], type: "scatter", mode: "text+markers", text: [mark.text], textposition: "bottom right",
      textfont: { size: 13, color: "var(--fg)" }, marker: { color: slot.color, size: 9, line: { color: "var(--panel)", width: 2 } },
      hoverinfo: "skip", opacity: strength(slot),
    } as Data);
  }
  const aim = target == null ? null : levelMark(target, `Target ${Math.round(target * 100)}%`);
  const annotations: Partial<Layout["annotations"][number]>[] = [
    ...(aim ? [aim.annotation] : []),
    ...lines.map(({ slot, y: ys }, i) => ({
      xref: "paper" as const, x: 1, xanchor: "left" as const, xshift: 8, y: ys[ys.length - 1], yanchor: "middle" as const,
      yshift: ends[i] - labels[i], showarrow: false, opacity: focusId && slot.id !== focusId ? 0.35 : 1,
      text: `<span style="color:${resolveColor(slot.color, colors)}">●</span> ${plain(shortName(slot.name))}`,
      font: { size: 13, color: "var(--fg)" },
    })),
  ];
  return (
    <Plot
      data={data}
      layout={{
        ...baseLayout, height, margin, showlegend: false, hovermode: "x unified", shapes: aim ? [aim.shape] : [],
        annotations: annotations as Layout["annotations"],
        yaxis: { ...baseLayout.yaxis, range: y.range, tickformat: yTick(y.format),
          ticks: "outside", ticklen: 8, tickcolor: "transparent" },
        xaxis: { ...baseLayout.xaxis, range: x?.range ?? edges(lines.flatMap((l) => l.x)),
          ticks: "outside", ticklen: 6, tickcolor: "transparent",
          title: { text: x?.title, standoff: 6, font: { size: 12.5 } } },
      }}
      config={config}
      style={{ width: "100%" }}
    />
  );
}

function edges(values: number[]): [number, number] {
  return [Math.min(...values), Math.max(...values)];
}

/** From zero, or below it for a plan that goes into debt, to a little above the highest point. */
function moneyRange(lines: Line[]): [number, number] {
  const [low, high] = edges(lines.flatMap((l) => l.y));
  return [Math.min(0, low * 1.05), Math.max(high * 1.06, 1)];
}

/** The success all of the plans aim for, or null when they aim for different ones. */
function sharedTarget(slots: CompareSlot[]): number | null {
  const targets = new Set(slots.map((s) => s.scenario.sim.success_threshold));
  return targets.size === 1 ? [...targets][0] : null;
}

const onAxis = (slot: CompareSlot, axisMode: "age" | "year", age: number) =>
  (axisMode === "age" ? age : age + slot.scenario.profile.birth_year);

/** Success for each age you might stop at, with a dot where each plan first meets its target. */
export const CompareWhenChart = React.memo(function CompareWhenChart({ slots, axisMode, ...rest }: CompareChartProps) {
  const lines: Line[] = slots.filter((s) => s.sweep).map((slot) => {
    const { sweep, threshold } = slot.sweep!;
    const ages = Object.keys(sweep).map(Number).sort((a, b) => a - b);
    const first = ages.find((a) => sweep[String(a)] >= threshold);
    return {
      slot, x: ages.map((a) => onAxis(slot, axisMode, a)), y: ages.map((a) => sweep[String(a)]),
      mark: first == null ? undefined
        : { x: onAxis(slot, axisMode, first), y: sweep[String(first)], text: String(onAxis(slot, axisMode, first)) },
    };
  });
  if (!lines.length) return null;
  // the years when nothing or everything works say little, so the climb fills the width
  const climb = lines.flatMap((l) => l.x.filter((_, i) => l.y[i] > 0.005 && l.y[i] < 0.995));
  const [left, right] = edges(lines.flatMap((l) => l.x));
  const [from, to] = climb.length ? edges(climb) : [left, right];
  return <LineChart lines={lines} {...rest} target={sharedTarget(slots)}
    y={{ format: "percent", range: [0, 1.06] }}
    x={{ range: [Math.max(left, from - 2), Math.min(right, Math.max(to + 2, from + 10))], title: axisMode === "age" ? "If you retire at" : "If you retire in" }} />;
});

/** Net worth in a typical future. Spreads would overlap into mud, so they have their own view. */
export const CompareWorthChart = React.memo(function CompareWorthChart({ slots, axisMode, ...rest }: CompareChartProps) {
  const lines: Line[] = slots.map((slot) => {
    const x = xValues(slot.result, axisMode);
    const y = worthFan(slot.result).p50;
    const retire = onAxis(slot, axisMode, slot.scenario.retirement_age);
    const i = isRetired(slot.scenario) ? -1 : x.indexOf(retire);
    return { slot, x, y, mark: i > 0 ? { x: retire, y: y[i], text: "" } : undefined };
  });
  return <LineChart lines={lines} {...rest} y={{ format: "money", range: moneyRange(lines) }} />;
});

/** The share of futures that still have money at each age. */
export const CompareLastingChart = React.memo(function CompareLastingChart({ slots, axisMode, ...rest }: CompareChartProps) {
  const lines: Line[] = slots.map((slot) => ({
    slot, x: axisMode === "age" ? slot.result.ages : slot.result.years, y: slot.result.survival_curve,
  }));
  const target = sharedTarget(slots);
  // most plans stay near the top, where a scale from zero would press them together
  const lowest = Math.min(target ?? 1, ...lines.flatMap((l) => l.y));
  const floor = Math.max(0, Math.floor(lowest * 10 - 0.5) / 10);
  return <LineChart lines={lines} {...rest} target={target}
    y={{ format: "percent", range: [floor, 1 + (1 - floor) * 0.04] }} />;
});

/** Money that can be spent without a penalty, from shortly before retiring to 59½. */
export const CompareReachChart = React.memo(function CompareReachChart({ slots, axisMode, ...rest }: CompareChartProps) {
  const lines: Line[] = slots.filter((s) => s.result.bridge?.has_bridge && s.result.accessibility_fan?.p50).map((slot) => {
    const { ages, accessibility_fan: fan } = slot.result;
    const { retirement_age: retire } = slot.scenario;
    // At 60 the locked accounts open, and the jump would flatten everything before it.
    const shown = ages.map((age, i) => ({ age, y: fan.p50[i] ?? 0 })).filter(({ age }) => age <= 59 && age >= retire - 3);
    const at = shown.find(({ age }) => age === retire);
    return {
      slot, x: shown.map(({ age }) => onAxis(slot, axisMode, age)), y: shown.map(({ y }) => y),
      mark: at && { x: onAxis(slot, axisMode, retire), y: at.y, text: "" },
    };
  }).filter((l) => l.x.length > 0);
  if (!lines.length) return null;
  return <LineChart lines={lines} {...rest} y={{ format: "money", range: moneyRange(lines) }} />;
});

/** Spending on extras each year, counted by how much it can be enjoyed at that age. */
export const enjoyedSpending = (slot: CompareSlot): number[] =>
  discretionaryPlanSeries(slot.scenario, slot.result.ages).map((planned, i) =>
    planned * (slot.result.spending_mult_median?.[i] ?? 1) * enjoymentFactor(slot.result.ages[i]));

export const CompareEnjoymentChart = React.memo(function CompareEnjoymentChart({ slots, axisMode, ...rest }: CompareChartProps) {
  const lines: Line[] = slots.map((slot) => ({
    slot, x: axisMode === "age" ? slot.result.ages : slot.result.years, y: enjoyedSpending(slot),
  }));
  return <LineChart lines={lines} {...rest} y={{ format: "money", range: moneyRange(lines) }} />;
});
