// Shared chart infrastructure: the Plotly wrapper and its key, the shared look, the
// color of each account, axis/format helpers, and life-stage markers. The single source
// of truth for how every chart looks, so a theming or palette change lands once.

import React, { useEffect, useMemo, useRef, useState } from "react";
import type { Config, Data, Layout, PlotlyHTMLElement, Shape } from "plotly.js";
import { pageColors, resolveColors, useTheme } from "../theme";
import type { SimulateResult } from "../types";

// The Cartesian build has every chart type used here and is a third of the full size. It
// loads on its own, so the page appears without waiting for it.
const plotly = import("plotly.js-cartesian-dist-min").then((module) => module.default);

/** Plotly writes the range it settles on into the axes it is given. Without a copy, that
 *  lands in the shared `baseLayout`, and later charts lose the range they ask for. */
const ownAxes = (layout: Partial<Layout>): Partial<Layout> => Object.fromEntries(
  Object.entries(layout).map(([key, part]) => [key, /^[xy]axis/.test(key) ? { ...(part as object) } : part]));

interface KeyItem { id: string; name: string; color: string; shape: string }

/** What the key says: each named trace once, drawn as it looks on the chart. */
export function keyOf(data: Data[], reversed = false): KeyItem[] {
  const items: KeyItem[] = [];
  for (const [i, trace] of (data as any[]).entries()) {
    if (trace.showlegend === false || !trace.name || trace.type === "heatmap") continue;
    const id = trace.legendgroup ?? `${i}`;
    if (items.some((item) => item.id === id)) continue;
    const marker = Array.isArray(trace.marker?.color) ? undefined : trace.marker?.color;
    const filled = trace.type === "bar" || trace.type === "histogram" || (trace.fill && trace.fill !== "none" && !trace.line?.width) || trace.stackgroup;
    items.push({
      id, name: trace.name,
      color: trace.type === "bar" ? marker : trace.mode === "markers" ? marker : filled ? trace.fillcolor ?? trace.line?.color : trace.line?.color ?? marker,
      shape: filled ? "" : trace.mode === "markers" ? "is-point" : trace.line?.dash && trace.line.dash !== "solid" ? "is-line is-dashed" : "is-line",
    });
  }
  return reversed ? items.reverse() : items;
}

const KEY_ROOM = 28;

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
 * FanChart's hover) the drawn element.
 *
 * Colors arrive by name ("var(--series-1)") and are given their values here. The key is
 * the page's own, above the chart; pressing a name hides that series. */
export function Plot({ data: named, layout: namedLayout, config: options, style, onDraw }: {
  data: Data[];
  layout: Partial<Layout>;
  config?: Partial<Config>;
  style?: React.CSSProperties;
  onDraw?: (gd: PlotlyHTMLElement) => void;
}) {
  const theme = useTheme((t) => t.theme);
  const [hidden, setHidden] = useState<string[]>([]);
  const key = useMemo(() => (namedLayout.showlegend === false ? []
    : keyOf(named, namedLayout.legend?.traceorder === "reversed")), [named, namedLayout]);
  const keyed = key.length > 1;
  // a change of theme changes what the names stand for, so it draws again
  const colors = useMemo(() => pageColors(theme), [theme]);
  const data = useMemo(() => resolveColors(named.map((trace: any, i) => (
    hidden.includes(trace.legendgroup ?? `${i}`) ? { ...trace, visible: false } : trace)), colors), [colors, named, hidden]);
  const layout = useMemo(() => ownAxes(resolveColors({
    ...namedLayout, showlegend: false,
    ...(keyed && namedLayout.height ? { height: namedLayout.height - KEY_ROOM } : {}),
  }, colors)), [colors, namedLayout, keyed]);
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
    <div ref={wrapRef} className="chart" style={{ width: "100%" }}>
      {keyed && (
        <div className="chart-key">
          {key.map((item) => (
            <button type="button" key={item.id} aria-pressed={!hidden.includes(item.id)} title={hidden.includes(item.id) ? "Show it" : "Hide it"}
              onClick={() => setHidden(hidden.includes(item.id) ? hidden.filter((id) => id !== item.id) : [...hidden, item.id])}>
              <i className={item.shape} style={{ "--key": item.color } as React.CSSProperties} />{item.name}
            </button>
          ))}
        </div>
      )}
      <div ref={plotRef} style={style ?? { position: "relative", display: "inline-block" }} />
    </div>
  );
}

export const ACCENT = "var(--series-1)";

/** The look every chart starts from: one quiet set of level lines, words in the page's
 *  own type, and no line that carries no number. */
export const baseLayout: Partial<Layout> = {
  paper_bgcolor: "transparent",
  plot_bgcolor: "transparent",
  font: { color: "var(--mark-words)", size: 12.5, family: "Lato, Segoe UI, sans-serif" },
  margin: { l: 52, r: 14, t: 26, b: 34 },
  bargap: 0.22,
  xaxis: {
    showgrid: false, zeroline: false, automargin: true, title: { standoff: 10 },
    // a thin guide that finds the nearest year under the pointer
    showspikes: true, spikemode: "across", spikesnap: "hovered data",
    spikecolor: "var(--mark)", spikethickness: 1, spikedash: "dot",
  },
  yaxis: { gridcolor: "var(--grid)", zeroline: true, zerolinecolor: "var(--axis)", zerolinewidth: 1, nticks: 6 },
  hoverlabel: {
    bgcolor: "var(--panel-2)", bordercolor: "var(--border-strong)",
    font: { color: "var(--fg)", size: 13 },
  },
};

// responsive:false on purpose — the Plot wrapper owns resizing (deferred, settled
// measurement). Plotly's built-in responsive handler fires too early on grid reflow.
export const config: Partial<Config> = { displayModeBar: false, responsive: false };

export function xValues(result: SimulateResult, axisMode: "age" | "year", extraPoint = true): number[] {
  const base = axisMode === "age" ? result.ages : result.years;
  // a balance series has one more point than there are years: the first is today, at your age
  // now, and the last is the end of the final year
  return extraPoint ? [...base, base[base.length - 1] + 1] : [...base];
}

/** The color of each account and income, the same on every chart. The values are in
 *  styles/tokens.css. Kinds of Roth money share one hue in three steps. */
export const FLOW_COLORS: Record<string, string> = {
  wages: "var(--pay)",
  ss: "var(--benefit)",
  cash: "var(--cash)",
  taxable: "var(--brokerage)",
  trad: "var(--traditional)",
  match: "var(--match)",
  roth: "var(--roth)",
  roth_basis: "var(--roth)",
  roth_matured_conversions: "var(--roth-conversions)",
  roth_earnings: "var(--roth-earnings)",
  hsa: "var(--hsa)",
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

export interface LifeMark { age: number; label: string }

/** Thin upright lines at the ages that matter (retire, 59½, 65, 75), drawn the same on
 * every chart with time along the foot. Converts age to x for the axis in use. */
export function lifeStageMarkers(axisMode: "age" | "year", birthYear: number | undefined,
                                 marks: LifeMark[], firstAge = -Infinity): { shapes: Partial<Shape>[]; annotations: any[] } {
  const seen = marks.filter((m) => m.age > firstAge); // today or behind you: nothing to mark
  const drawn = seen.map((m) => ageMark(axisMode === "age" ? m.age : m.age + (birthYear ?? 0), m.label));
  return { shapes: drawn.map((d) => d.shape), annotations: drawn.map((d) => d.annotation) };
}

/** One upright line and the word over it. */
export function ageMark(x: number, text: string): { shape: Partial<Shape>; annotation: any } {
  return {
    shape: { type: "line", x0: x, x1: x, y0: 0, y1: 1, yref: "paper", line: { color: "var(--mark)", width: 1 } },
    annotation: { x, y: 1, yref: "paper", yanchor: "bottom", showarrow: false, text, font: { color: "var(--mark-words)", size: 12 } },
  };
}

/** One level line, such as a target, and the word on it. */
export function levelMark(y: number, text: string): { shape: Partial<Shape>; annotation: any } {
  return {
    shape: { type: "line", xref: "paper", x0: 0, x1: 1, y0: y, y1: y, line: { color: "var(--mark)", width: 1, dash: "dot" } },
    annotation: { xref: "paper", x: 0, y, xanchor: "left", yanchor: "bottom", showarrow: false, text, font: { color: "var(--mark-words)", size: 12 } },
  };
}
