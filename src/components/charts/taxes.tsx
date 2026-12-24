// Tax charts: tax and tax rates by stage of life, required withdrawals against spending, and
// the plan under higher taxes.
import React, { useEffect, useRef, useState } from "react";
import type { Annotations, Data, Layout, Shape } from "plotly.js";
import { fmtShort } from "../../format";
import { sumOver, type TaxStage } from "../../taxStages";
import { tint } from "../../theme";
import type { SimulateResult } from "../../types";
import { ACCENT, FLOW_COLORS, Plot, baseLayout, config } from "../chartShared";

const SECOND = "var(--series-2)";

type AxisMode = "age" | "year";
type Ages = Pick<SimulateResult, "ages" | "years">;

const xOf = (result: Ages, axisMode: AxisMode) => (axisMode === "age" ? result.ages : result.years);

const barLayout: Partial<Layout> = {
  ...baseLayout,
  hovermode: "x unified",
  barmode: "stack",
  yaxis: { ...baseLayout.yaxis, tickformat: "$.3~s", rangemode: "tozero" },
};

/** A sum of simulated years, rounded like the estimate it is. */
const roughly = (v: number) => fmtShort(Number(v.toPrecision(2)));

/** How wide the chart is drawn, so that a name is only written where it fits. */
function useWidth() {
  const ref = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);
  useEffect(() => {
    if (!ref.current) return;
    const watch = new ResizeObserver(([entry]) => setWidth(entry.contentRect.width));
    watch.observe(ref.current);
    return () => watch.disconnect();
  }, []);
  return [ref, width] as const;
}

const HEAD = 46; // room above the plot for a stage's name and amount
const FOOT = 34; // room below it for the ages
const KEY = 28; // what Plot takes from the height for the key above
const GAP = 10; // between that key and the names of the stages
const SIDES = 66; // both side margins

/** A fine line where each stage of life begins, with its name and, if given, its amount. */
function stageMarks(stages: TaxStage[], result: Ages, axisMode: AxisMode, width: number, plotHeight: number,
                    amount?: (stage: TaxStage) => string): { shapes: Partial<Shape>[]; annotations: Partial<Annotations>[] } {
  const shift = axisMode === "age" ? 0 : result.years[0] - result.ages[0];
  const perYear = Math.max(0, width - SIDES) / Math.max(1, result.ages.length);
  const top = 1 + HEAD / plotHeight;
  return {
    shapes: stages.slice(1).map((s) => ({
      type: "line", layer: "below", x0: s.from + shift - 0.5, x1: s.from + shift - 0.5, y0: 0, y1: top, yref: "paper",
      line: { color: "var(--axis)", width: 1 },
    })),
    annotations: stages.filter((s) => (s.to - s.from + 1) * perYear > s.label.length * 6.3 + 10).flatMap((s) => {
      const at = {
        x: s.from + shift - 0.5, y: top, yref: "paper", xanchor: "left", yanchor: "top", showarrow: false,
        xshift: s === stages[0] ? 0 : 5,
      } as const;
      return [
        { ...at, text: s.label, font: { color: "var(--mark-words)", size: 12.5 } },
        ...(amount ? [{ ...at, yshift: -17, text: `<b>${amount(s)}</b>`, font: { color: "var(--strong)", size: 14.4 } }] : []),
      ];
    }),
  };
}

/** Tax in each year of the plan. `without` adds the same plan without Roth conversions. */
export const TaxByYearChart = React.memo(function TaxByYearChart(props: {
  result: SimulateResult; axisMode: AxisMode; stages: TaxStage[]; without?: number[]; height?: number;
}) {
  const { result, axisMode, stages, without } = props;
  const [box, width] = useWidth();
  const height = props.height ?? 340;
  const tax = result.taxes_median_real;
  const keyRoom = without ? KEY + GAP : 0;
  const marks = stageMarks(stages, result, axisMode, width, height - HEAD - FOOT - keyRoom, (s) => {
    const paid = sumOver(result.ages, tax, s.from, s.to);
    if (!without) return roughly(paid);
    const more = sumOver(result.ages, without, s.from, s.to) - paid;
    return Math.abs(more) < Math.max(1000, paid * 0.05) ? "Same" : `${roughly(Math.abs(more))} ${more > 0 ? "more" : "less"}`;
  });
  const x = xOf(result, axisMode);
  const data: Data[] = [
    { x, y: tax, type: "bar", name: without ? "Your plan" : "Tax", marker: { color: ACCENT, cornerradius: 3 } as object,
      hovertemplate: `${without ? "Your plan" : "Tax"} %{y:$,.0f}<extra></extra>` },
    ...(without ? [{ x, y: without, type: "scatter", mode: "lines", name: "Without conversions",
      line: { color: SECOND, width: 2, shape: "hvh" }, hovertemplate: "Without conversions %{y:$,.0f}<extra></extra>" } as Data] : []),
  ];
  return (
    <div ref={box}>
      <Plot data={data} config={config} style={{ width: "100%" }} layout={{
        ...barLayout, height, showlegend: Boolean(without),
        margin: { ...baseLayout.margin, t: HEAD + (without ? GAP : 0), b: FOOT },
        shapes: marks.shapes, annotations: marks.annotations as Layout["annotations"],
      }} />
    </div>
  );
});

/** Two tax rates by year: on the next dollar, and across all income. */
export const TaxRateChart = React.memo(function TaxRateChart(props: {
  result: SimulateResult; axisMode: AxisMode; stages: TaxStage[]; height?: number;
}) {
  const { result, axisMode, stages } = props;
  const [box, width] = useWidth();
  const height = props.height ?? 340;
  const head = 28;
  const marks = stageMarks(stages, result, axisMode, width, (height - head - FOOT - KEY - GAP) * HEAD / head);
  const line = (y: number[], name: string, hover: string, color: string): Data => ({
    x: xOf(result, axisMode), y, type: "scatter", mode: "lines", name, line: { color, width: 2, shape: "hvh" },
    hovertemplate: `${hover} %{y:.0%}<extra></extra>`,
  });
  return (
    <div ref={box}>
      <Plot config={config} style={{ width: "100%" }} data={[
        line(result.marginal_rate_median, "On the next dollar", "On the next dollar", SECOND),
        line(result.effective_rate_median, "On all your income", "On all your income", ACCENT),
      ]} layout={{
        ...barLayout, height, margin: { ...baseLayout.margin, t: head + GAP, b: FOOT },
        yaxis: { ...barLayout.yaxis, tickformat: ".0%" },
        shapes: marks.shapes, annotations: marks.annotations as Layout["annotations"],
      }} />
    </div>
  );
});

/** Required withdrawals from the first one on, split where they pass what you spend. */
export const RequiredChart = React.memo(function RequiredChart(props: {
  result: SimulateResult; axisMode: AxisMode; from: number; careFrom?: number; height?: number;
}) {
  const { result, axisMode, from, careFrom } = props;
  const start = Math.max(0, result.ages.findIndex((a) => a >= from));
  const x = xOf(result, axisMode).slice(start);
  const required = result.rmds_median_real.slice(start);
  const spending = result.expenses_median_real.slice(start);
  const care = careFrom == null ? -1 : result.ages.slice(start).findIndex((a) => a >= careFrom);
  const data: Data[] = [
    { x, y: required.map((v, i) => Math.min(v, spending[i])), type: "bar", name: "Withdrawn and spent",
      marker: { color: tint(FLOW_COLORS.trad, 45) }, hovertemplate: "Withdrawn and spent %{y:$,.0f}<extra></extra>" },
    { x, y: required.map((v, i) => Math.max(v - spending[i], 0)), type: "bar", name: "More than you spend",
      marker: { color: FLOW_COLORS.trad, cornerradius: 3 } as object, hovertemplate: "More than you spend %{y:$,.0f}<extra></extra>" },
    { x, y: spending, type: "scatter", mode: "lines", name: "Your spending",
      line: { color: "var(--strong)", width: 2, shape: "hvh" }, hovertemplate: "Your spending %{y:$,.0f}<extra></extra>" },
  ];
  return (
    <Plot data={data} config={config} style={{ width: "100%" }} layout={{
      ...barLayout, height: props.height ?? 320,
      xaxis: { ...barLayout.xaxis, dtick: x.length > 24 ? 5 : x.length > 12 ? 2 : 1 },
      annotations: care < 0 ? [] : [{
        x: x[care] - 0.5, y: Math.max(...spending.slice(care)), xanchor: "left", yanchor: "bottom", showarrow: false,
        text: "With care", font: { color: "var(--mark-words)", size: 12.5 },
      }] as Layout["annotations"],
    }} />
  );
});

/** Tax by year as the law stands, with what higher taxes would add on top. */
export const HigherTaxChart = React.memo(function HigherTaxChart(props: {
  result: SimulateResult; axisMode: AxisMode; today: number[]; higher: number[]; height?: number;
}) {
  const x = xOf(props.result, props.axisMode);
  return (
    <Plot config={config} style={{ width: "100%" }} data={[
      { x, y: props.today, type: "bar", name: "Under today's law", marker: { color: tint(ACCENT, 55) },
        hovertemplate: "Under today's law %{y:$,.0f}<extra></extra>" },
      { x, y: props.higher.map((v, i) => Math.max(0, v - props.today[i])), type: "bar", name: "Added by higher taxes",
        marker: { color: SECOND, cornerradius: 3 } as object, hovertemplate: "Added %{y:$,.0f}<extra></extra>" },
    ]} layout={{ ...barLayout, height: props.height ?? 320 }} />
  );
});
