// Shared chart infrastructure: the Plotly wrapper, dark theme, the semantic
// color system, axis/format helpers, and life-stage markers. The single source
// of truth for how every chart looks, so a theming or palette change lands once.

import React, { useEffect, useMemo, useRef } from "react";
import type { Config, Data, Layout, PlotlyHTMLElement, Shape } from "plotly.js";
import { onLight, useTheme } from "../theme";
import type { SimulateResult } from "../types";

// The Cartesian build has every chart type used here and is a third of the full size. It
// loads on its own, so the page appears without waiting for it.
const plotly = import("plotly.js-cartesian-dist-min").then((module) => module.default);

/** Plotly writes the range it settles on into the axes it is given. Without a copy, that
 *  lands in the shared `baseLayout`, and later charts lose the range they ask for. */
const ownAxes = (layout: Partial<Layout>): Partial<Layout> => Object.fromEntries(
  Object.entries(layout).map(([key, part]) => [key, /^[xy]axis/.test(key) ? { ...(part as object) } : part]));

/** Draws a Plotly chart, redraws it when its props change, and makes sure that it chart reliably resizes to its CONTAINER, whatever
 * triggers the change. Plotly's own `responsive: true` only fires synchronously on
 * the window `resize` event — but our auto-fit grids (`repeat(auto-fit, minmax(...))`)
 * reflow their column count on maximize/restore, so Plotly measures the tile BEFORE
 * the grid has settled and locks in a stale width. The chart then stays the wrong
 * size (too wide → overflowing neighbours, or too narrow) until a remount, which is
 * why swapping tabs or maximizing twice "fixes" it. Container-only changes (sidebar
 * toggle) emit no window resize at all, so Plotly never reacts.
 *
 * The fix: we own resizing entirely (config sets `responsive: false`). Both a
 * ResizeObserver on the wrapper AND a window `resize` listener funnel into one
 * scheduler that defers the actual resize across two animation frames — long enough
 * for the browser to finish the grid relayout, so we always measure the SETTLED
 * container width rather than an intermediate one. `onDraw` hands callers (e.g.
 * FanChart's hover) the drawn element. */
export function Plot({ data: darkData, layout: darkLayout, config: options, style, onDraw }: {
  data: Data[];
  layout: Partial<Layout>;
  config?: Partial<Config>;
  style?: React.CSSProperties;
  onDraw?: (gd: PlotlyHTMLElement) => void;
}) {
  const light = useTheme((t) => t.theme === "light");
  const data = useMemo(() => (light ? onLight(darkData) : darkData), [light, darkData]);
  const layout = useMemo(() => (light ? onLight(darkLayout) : ownAxes(darkLayout)), [light, darkLayout]);
  const wrapRef = useRef<HTMLDivElement>(null);
  const plotRef = useRef<HTMLDivElement>(null);
  const drawnRef = useRef(false);
  const onDrawRef = useRef(onDraw);
  useEffect(() => { onDrawRef.current = onDraw; });
  const scheduleRef = useRef<() => void>(() => {});

  useEffect(() => {
    let replaced = false;
    void plotly.then(async (Plotly) => {
      const el = plotRef.current;
      if (replaced || !el) return;
      const gd = await Plotly.react(el, data, layout, options);
      if (replaced) return;
      onDrawRef.current?.(gd);
      if (!drawnRef.current) {
        drawnRef.current = true;
        // The first draw can measure a stale or zero container width during a tab's mount
        // reflow, leaving the chart collapsed until something else nudges it (e.g. pinning
        // another scenario). Resize to the settled container.
        scheduleRef.current();
      }
    });
    return () => { replaced = true; };
  }, [data, layout, options]);

  useEffect(() => {
    const el = plotRef.current;
    return () => {
      drawnRef.current = false;
      void plotly.then((Plotly) => { if (el) Plotly.purge(el); });
    };
  }, []);

  useEffect(() => {
    const el = wrapRef.current;
    if (!el) return;
    const resizeNow = () => {
      if (drawnRef.current && plotRef.current) {
        const drawn = plotRef.current;
        void plotly.then((Plotly) => { if (drawn.isConnected) void Plotly.Plots.resize(drawn); });
      }
    };
    let t0 = 0, t1 = 0;
    const schedule = () => {
      // Resize immediately AND on trailing timers. The immediate pass handles the
      // common case where the container is already settled (and any environment
      // where requestAnimationFrame is starved). The deferred passes re-measure
      // after the browser finishes the grid relayout, correcting a width read
      // mid-reflow on maximize/restore — the bug where a chart locks in a stale
      // size until a remount. Timers (not rAF) so it fires even when idle; the
      // clears coalesce a burst of drag-resize events onto one trailing resize.
      resizeNow();
      clearTimeout(t0);
      clearTimeout(t1);
      t0 = window.setTimeout(resizeNow, 60);
      t1 = window.setTimeout(resizeNow, 250);
    };
    scheduleRef.current = schedule;
    const ro = typeof ResizeObserver !== "undefined" ? new ResizeObserver(schedule) : null;
    ro?.observe(el);
    window.addEventListener("resize", schedule);
    return () => {
      ro?.disconnect();
      window.removeEventListener("resize", schedule);
      clearTimeout(t0);
      clearTimeout(t1);
    };
  }, []);
  return (
    <div ref={wrapRef} style={{ width: "100%" }}>
      <div ref={plotRef} style={style ?? { position: "relative", display: "inline-block" }} />
    </div>
  );
}

const FG = "#c9d1d9";
const GRID = "#2d333b";
export const ACCENT = "#58a6ff";

export const baseLayout: Partial<Layout> = {
  paper_bgcolor: "transparent",
  plot_bgcolor: "transparent",
  font: { color: FG, size: 12, family: "Inter, system-ui, sans-serif" },
  margin: { l: 60, r: 16, t: 24, b: 62 },
  // themed hover spikeline (was an off-theme white/red default under x-unified hover).
  // showspikes + spikemode are required — without them Plotly's unified-hover line
  // falls back to its default white/red styling and ignores spikecolor. Snap to the
  // hovered point and keep it a dim, dotted slate guide so it reads as part of the
  // theme rather than a bright crosshair.
  xaxis: {
    gridcolor: GRID, zeroline: false, showspikes: true, spikemode: "across",
    spikesnap: "hovered data", spikecolor: "#6e7681", spikethickness: 1, spikedash: "dot",
  },
  yaxis: { gridcolor: GRID, zeroline: false },
  showlegend: true,
  // held to the bottom edge, so it never meets an axis title however tall the chart is
  legend: { orientation: "h", yref: "container", y: 0, yanchor: "bottom", x: 0 },
  hoverlabel: {
    bgcolor: "#1c2128", bordercolor: "#2d333b",
    font: { color: FG, size: 12 },
  },
};

// responsive:false on purpose — the Plot wrapper owns resizing (deferred, settled
// measurement). Plotly's built-in responsive handler fires too early on grid reflow.
export const config: Partial<Config> = { displayModeBar: false, responsive: false };

export function xValues(result: SimulateResult, axisMode: "age" | "year", extraPoint = true): number[] {
  const base = axisMode === "age" ? result.ages : result.years;
  // fan series have T+1 points ([0] = today); ages/years have T
  return extraPoint ? [base[0] - 1, ...base] : [...base];
}

/** App-wide semantic palette — the single source of truth for flow/account colors.
 * One hue family per tax bucket, so a given concept keeps the SAME color on every
 * chart, and semantically-related flows share a family but stay distinguishable by
 * shade:
 *   • Traditional / pre-tax → gold   (Traditional, Employer Match)
 *   • Roth                  → green  (contributions → conversions → earnings, dark→light)
 *   • Taxable / Brokerage   → blue
 *   • HSA                   → purple
 *   • Cash                  → gray
 * Income flows (not accounts) sit off the account hues so they never read as a draw:
 *   • Active Income (work)  → teal
 *   • Social Security       → magenta
 */
export const FLOW_COLORS: Record<string, string> = {
  wages: "#39c5cf",                    // active income — teal
  ss: "#f778ba",                       // social security — magenta
  cash: "#8b949e",                     // gray
  taxable: "#58a6ff",                  // blue
  trad: "#d29922",                     // traditional / pre-tax — gold
  match: "#e3b341",                    // employer match (pre-tax) — light gold
  roth: "#3fb950",                     // roth contributions / basis — green
  roth_basis: "#3fb950",
  roth_matured_conversions: "#1a7f37", // matured conversions — dark green
  roth_earnings: "#7ee787",            // roth earnings — light green
  hsa: "#bc8cff",                      // purple
};

export const SOURCE_COLORS: Record<string, string> = {
  cash: FLOW_COLORS.cash,
  taxable: FLOW_COLORS.taxable,
  roth_basis: FLOW_COLORS.roth_basis,
  roth_matured_conversions: FLOW_COLORS.roth_matured_conversions,
  trad: FLOW_COLORS.trad,
  hsa: FLOW_COLORS.hsa,
  roth_earnings: FLOW_COLORS.roth_earnings,
};

export const POOL_COLORS: Record<string, string> = {
  taxable: FLOW_COLORS.taxable, trad: FLOW_COLORS.trad, roth: FLOW_COLORS.roth,
  hsa: FLOW_COLORS.hsa, cash: FLOW_COLORS.cash,
};
export const POOL_ORDER = ["taxable", "trad", "roth", "hsa", "cash"];

// Contribution-flow labels/colors (employer match + the destination pools);
// shared by the account-flows and annual-tax charts.
export const CONTRIB_LABELS: Record<string, string> = {
  match: "Employer Match", trad: "Traditional", roth: "Roth", hsa: "HSA",
  taxable: "Brokerage", cash: "Cash",
};
export const CONTRIB_COLORS: Record<string, string> = {
  match: FLOW_COLORS.match, trad: FLOW_COLORS.trad, roth: FLOW_COLORS.roth,
  hsa: FLOW_COLORS.hsa, taxable: FLOW_COLORS.taxable, cash: FLOW_COLORS.cash,
};

export type YFmt = "money" | "percent" | "multiplier";
export const yTick = (f: YFmt) => (f === "money" ? "$.3~s" : f === "percent" ? ".0%" : ".2f");
export const yHover = (f: YFmt) => (f === "money" ? "%{y:$,.0f}" : f === "percent" ? "%{y:.1%}" : "%{y:.2f}×");

export interface LifeMark { age: number; label: string; color?: string }

/** Dashed vertical guides at life-stage ages (retire / 59½ / 65 / 75 / SS), so
 * every time-axis chart marks the same milestones consistently instead of each
 * reinventing them. Converts age→x for the active axis mode. */
export function lifeStageMarkers(axisMode: "age" | "year", birthYear: number | undefined,
                                 marks: LifeMark[], firstAge = -Infinity): { shapes: Partial<Shape>[]; annotations: any[] } {
  const shapes: Partial<Shape>[] = [];
  const annotations: any[] = [];
  for (const m of marks) {
    if (m.age <= firstAge) continue; // today or behind you: nothing to mark
    const xv = axisMode === "age" ? m.age : m.age + (birthYear ?? 0);
    shapes.push({
      type: "line", x0: xv, x1: xv, y0: 0, y1: 1, yref: "paper",
      line: { color: m.color ?? "#8b949e", width: 1.5, dash: "dash" },
    });
    annotations.push({
      x: xv, y: 1, yref: "paper", yanchor: "bottom", showarrow: false,
      text: m.label, font: { color: m.color ?? "#8b949e", size: 10 },
    });
  }
  return { shapes, annotations };
}
