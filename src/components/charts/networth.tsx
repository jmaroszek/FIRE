// Net-worth fan and retirement-age decision charts.
import React, { useRef, useState } from "react";
import type { Data, Layout, Shape } from "plotly.js";
import type {
  SimulateResult, Snapshot,
} from "../../types";
import { fmtTipMoney } from "../../format";
import { percentileAt } from "../../math";
import {
  ACCENT, Plot, baseLayout, config, xValues,
} from "../chartShared";


export const FanChart = React.memo(function FanChart(props: {
  result: SimulateResult;
  axisMode: "age" | "year";
  display: "real" | "nominal";
  retirementMarker?: number | null;
  snapshots?: Snapshot[];
  startYear?: number;
  birthYear?: number;
  glidepathToZero?: boolean;
  height?: number;
  /** For the Overview: no title of its own, and scaled to the middle line so the
   *  working years are not flattened by the best futures. */
  compact?: boolean;
}) {
  const fan = props.result.fan[props.display];
  const x = xValues(props.result, props.axisMode);
  const gdRef = useRef<any>(null);
  const [tip, setTip] = useState<{
    px: number; py: number; flip: boolean;
    dollars: string; where: string; pct: string | null; median: string;
  } | null>(null);

  const onMove = (e: React.MouseEvent<HTMLDivElement>) => {
    const gd = gdRef.current;
    const xa = gd?._fullLayout?.xaxis;
    const ya = gd?._fullLayout?.yaxis;
    if (!xa || !ya) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const px = e.clientX - rect.left;
    const py = e.clientY - rect.top;
    const dataX = xa.p2d(px - xa._offset);
    const dataY = ya.p2d(py - ya._offset);
    const i = Math.round(dataX) - x[0];
    if (i < 0 || i >= x.length || dataY == null || !isFinite(dataY) || dataY < 0) {
      setTip(null);
      return;
    }
    setTip({
      px, py, flip: px > rect.width - 220,
      dollars: fmtTipMoney(Math.max(0, dataY)),
      where: `${props.axisMode === "age" ? "Age" : "Year"} ${x[0] + i}`,
      pct: percentileAt(fan, i, dataY),
      median: fmtTipMoney(fan.p50[i]),
    });
  };

  const band = (lo: string, hi: string, color: string, label: string): Data[] => [
    { x, y: fan[lo], type: "scatter", mode: "lines",
      line: { width: 0 }, hoverinfo: "skip", showlegend: false },
    { x, y: fan[hi], type: "scatter", mode: "lines", fill: "tonexty",
      fillcolor: color, line: { width: 0 }, name: label, hoverinfo: "skip" },
  ];
  const data: Data[] = [
    // outer 5–95% band first (drawn behind), then the tighter 25–75% band; the
    // 50% band alone visually understates tail risk on the app's anchor chart
    ...band("p5", "p95", "rgba(88,166,255,0.10)", "5–95%"),
    ...band("p25", "p75", "rgba(88,166,255,0.22)", "25–75%"),
    { x, y: fan.p50, type: "scatter", mode: "lines", name: "Typical",
      line: { color: ACCENT, width: 2.5 }, hoverinfo: "skip" },
  ];
  // Die-with-zero glidepath: a reference line from the median net worth at
  // retirement down to zero at the horizon. If the median fan floats well above
  // it, that gap is the estate you're on track to leave unspent (real $ only).
  if (props.glidepathToZero && props.display === "real" && props.retirementMarker != null) {
    const i = x.indexOf(props.retirementMarker);
    if (i >= 0) {
      data.push({
        x: [props.retirementMarker, x[x.length - 1]], y: [fan.p50[i], 0],
        type: "scatter", mode: "lines", name: "Die-With-Zero Glidepath",
        line: { color: "#f0883e", width: 1.5, dash: "dot" }, hoverinfo: "skip",
      });
    }
  }
  if (props.snapshots?.length && props.startYear != null && props.birthYear != null) {
    const sx = props.snapshots.map((s) => {
      const year = new Date(s.date).getFullYear();
      return props.axisMode === "age" ? year - props.birthYear! : year;
    });
    const sy = props.snapshots.map((s) =>
      Object.values(s.balances).reduce((a, b) => a + b, 0));
    data.push({
      x: sx, y: sy, type: "scatter", mode: "markers", name: "Actuals",
      marker: { color: "#f0883e", size: 9, symbol: "diamond" },
      hoverinfo: "skip",
    });
  }
  const shapes: Partial<Shape>[] = [];
  const annotations: Partial<Layout["annotations"][number]>[] = [];
  if (props.retirementMarker != null) {
    shapes.push({
      type: "line", x0: props.retirementMarker, x1: props.retirementMarker,
      y0: 0, y1: 1, yref: "paper",
      line: { color: "#d29922", width: 1.5, dash: "dash" },
    });
    annotations.push({
      x: props.retirementMarker, y: 1, yref: "paper",
      text: `Retire ${props.retirementMarker}`, showarrow: false,
      yanchor: "bottom", font: { color: "#d29922", size: 11 },
    });
  }
  return (
    <div style={{ position: "relative" }} onMouseMove={onMove}
      onMouseLeave={() => setTip(null)}>
      <Plot
        data={data}
        onDraw={(gd) => { gdRef.current = gd; }}
        layout={{
          ...baseLayout, shapes, annotations: annotations as Layout["annotations"],
          height: props.height ?? 420,
          hovermode: false,
          // Preserve the user's zoom/pan across the tooltip's mouse-move
          // re-renders; reset only when the scale itself changes (real↔nominal,
          // age↔year). Without this, drag-to-zoom is wiped on every mouse move.
          uirevision: `${props.display}-${props.axisMode}`,
          // Default the view to the likely range (~p75 + headroom) so the long
          // p95 tail doesn't stretch the axis to tens of millions. The full fan
          // is still drawn — double-click or drag to zoom out to it.
          yaxis: { ...baseLayout.yaxis, tickformat: "$.3~s",
            range: [0, Math.max(...(props.compact ? [] : fan.p75.filter((v) => isFinite(v))),
                                ...fan.p50.filter((v) => isFinite(v))) * (props.compact ? 1.5 : 1.1)],
            autorange: false },
          xaxis: baseLayout.xaxis,
          ...(props.compact ? { margin: { ...baseLayout.margin, t: 24 } } : {}),
          title: props.compact ? undefined : { text: `Net Worth (${props.display === "real" ? "Today's" : "Nominal"} $)`, font: { size: 14 } },
        }}
        config={config}
        style={{ width: "100%" }}
      />
      {tip && (
        <div className="chart-tip"
          style={{
            top: tip.py - 12,
            left: tip.flip ? undefined : tip.px + 16,
            right: tip.flip ? `calc(100% - ${tip.px - 16}px)` : undefined,
          }}>
          <div className="chart-tip-value">{tip.dollars}</div>
          <div className="chart-tip-sub">
            {tip.where}{tip.pct ? ` · ${tip.pct}` : ""}
          </div>
          <div className="chart-tip-sub">Median {tip.median}</div>
        </div>
      )}
    </div>
  );
});
