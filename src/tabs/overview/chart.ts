// The shapes behind the money chart: scales, smooth lines, and where each milestone's
// label goes. Pure, so the layout is testable without a page.

import { niceStep } from "../../math";

/** About `count` round values from `lo` to `hi`, always including zero when it is in range. */
export function roundTicks(lo: number, hi: number, count: number): number[] {
  if (!(hi > lo)) return [];
  const step = niceStep((hi - lo) / count);
  const out: number[] = [];
  for (let i = Math.ceil(lo / step); i * step <= hi; i++) out.push(i * step || 0);
  return out;
}

/** The ages worth naming on the axis: every ten years, or every five on a short stretch. */
export function ageTicks(from: number, to: number): number[] {
  const step = to - from > 28 ? 10 : to - from > 9 ? 5 : 2;
  const out: number[] = [];
  for (let age = Math.ceil(from / step) * step; age <= to; age += step) out.push(age);
  return out;
}

export type Point = readonly [x: number, y: number];

/** A smooth line that passes through every point and never overshoots one, so that a
 *  curve cannot show a high or a low that is not in the numbers. */
export function smoothPath(points: readonly Point[], start: "M" | "L" = "M"): string {
  const n = points.length;
  if (!n) return "";
  const at = (p: Point) => `${p[0].toFixed(1)},${p[1].toFixed(1)}`;
  if (n < 3) return start + points.map(at).join("L");
  const slope = points.slice(1).map((p, i) => (p[1] - points[i][1]) / (p[0] - points[i][0]));
  const tangent = points.map((_, i) => {
    if (i === 0) return slope[0];
    if (i === n - 1) return slope[n - 2];
    const [a, b] = [slope[i - 1], slope[i]];
    return a * b <= 0 ? 0 : Math.sign(a) * Math.min(Math.abs(a + b) / 2, 3 * Math.min(Math.abs(a), Math.abs(b)));
  });
  let path = start + at(points[0]);
  for (let i = 1; i < n; i++) {
    const [p, q] = [points[i - 1], points[i]];
    const third = (q[0] - p[0]) / 3;
    path += `C${at([p[0] + third, p[1] + tangent[i - 1] * third])} ${at([q[0] - third, q[1] - tangent[i] * third])} ${at(q)}`;
  }
  return path;
}

/** The area between two lines. */
export const bandPath = (upper: readonly Point[], lower: readonly Point[]): string =>
  `${smoothPath(upper)}${smoothPath([...lower].reverse(), "L")}Z`;

export interface Mark { x: number; width: number }
export interface Placed { lane: number; left: number; side: "left" | "right" }

const GAP = 14;

/** Put every label on the first row, on either side of its line, where no two labels meet
 *  and no line from the axis down to a label runs through another one. Marks `from` up to
 *  `to` try their left side first and go in order, and the rest go in from the far end. */
function placeFrom(marks: readonly Mark[], total: number, from: number, to: number) {
  const placed: (Placed & { x: number; right: number })[] = [];
  let crossings = 0;
  const crosses = (x: number, label: { left: number; right: number }) => x > label.left + 1 && x < label.right - 1;
  const lefts = [...marks.keys()].slice(from, to);
  const order = [...lefts, ...[...marks.keys()].filter((i) => i < from || i >= to).reverse()];
  for (const i of order) {
    const { x, width } = marks[i];
    const toRight = { side: "right" as const, left: x };
    const toLeft = { side: "left" as const, left: x - width };
    const inside = (i >= from && i < to ? [toLeft, toRight] : [toRight, toLeft]).filter((o) => o.left >= 0 && o.left + width <= total);
    // too wide for either side: keep it in the chart, across its own line
    const sides = (inside.length ? inside : [{ ...toRight, left: Math.max(0, Math.min(x, total - width)) }])
      .map((o) => ({ ...o, x, right: o.left + width }));
    const others = placed.filter(Boolean);
    const fits = (lane: number, me: { left: number; right: number }) => others.every((o) => (o.lane === lane
      ? me.right + GAP <= o.left || o.right + GAP <= me.left
      : o.lane > lane ? !crosses(o.x, me) : !crosses(x, o)));
    const free = lanesOf(others);
    const spot = [...Array(free + 1).keys()].flatMap((lane) => sides.map((side) => ({ lane, ...side })))
      .find((o) => fits(o.lane, o));
    if (!spot) crossings++;
    placed[i] = spot ?? { lane: free, ...sides[0] };
  }
  return { crossings, lanes: lanesOf(placed), labels: placed.map(({ lane, left, side }): Placed => ({ lane, left, side })) };
}

export const lanesOf = (placed: readonly { lane: number }[]): number => Math.max(-1, ...placed.map((p) => p.lane)) + 1;

/** A place for each label, on as few rows as can be found. `marks` are in order of `x`. */
export function placeLabels(marks: readonly Mark[], total: number): Placed[] {
  let best = placeFrom(marks, total, 0, 0);
  for (let from = 0; from < marks.length; from++) {
    for (let to = from + 1; to <= marks.length; to++) {
      const next = placeFrom(marks, total, from, to);
      if (next.crossings < best.crossings || (next.crossings === best.crossings && next.lanes < best.lanes)) best = next;
    }
  }
  return best.labels;
}
