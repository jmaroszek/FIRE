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
export interface Placed { lane: number; left: number; side: "left" | "right" | "over" }

const GAP = 14;

export const lanesOf = (placed: readonly { lane: number }[]): number => Math.max(-1, ...placed.map((p) => p.lane)) + 1;

/** Rows for labels whose sides are chosen, or null when two of them would each run through
 *  the other's line. A line that passes under a label has to end on a row above it. */
function rowsFor(labels: readonly (Mark & { left: number; right: number })[]): number[] | null {
  const under = (x: number, label: { left: number; right: number }) => x > label.left + 1 && x < label.right - 1;
  const above = labels.map((label, i) => labels.flatMap((o, j) => (j !== i && under(o.x, label) ? [j] : [])));
  const rows: number[] = [];
  let left = [...labels.keys()];
  while (left.length) {
    const ready = left.filter((i) => above[i].every((j) => rows[j] !== undefined));
    if (!ready.length) return null;
    for (const i of ready) {
      let row = Math.max(-1, ...above[i].map((j) => rows[j])) + 1;
      const taken = (r: number) => labels.some((o, j) => rows[j] === r
        && o.left < labels[i].right + GAP && labels[i].left < o.right + GAP);
      while (taken(row)) row++;
      rows[i] = row;
    }
    left = left.filter((i) => rows[i] === undefined);
  }
  return rows;
}

/** A place for each label, to the right or left of its line or under it, on as few rows as a short
 *  search finds: a run of labels is turned to the left, then single ones while that helps. */
export function placeLabels(marks: readonly Mark[], total: number): Placed[] {
  type Try = { turned: boolean[]; score: number; placed: Placed[] };
  const attempt = (turned: boolean[]): Try => {
    const labels = marks.map(({ x, width }, i) => {
      // near the right edge a label slides back under its own line instead
      const side = turned[i] && x >= width ? "left" as const : x + width <= total ? "right" as const : "over" as const;
      const left = side === "left" ? x - width : Math.max(0, Math.min(x, total - width));
      return { x, width, side, left, right: left + width };
    });
    const rows = rowsFor(labels);
    const placed = labels.map(({ left, side }, i): Placed => ({ lane: rows ? rows[i] : i, left, side }));
    // fewer rows first, then less line to follow
    const depth = placed.reduce((sum, o) => sum + o.lane, 0);
    return { turned, placed, score: (rows ? 0 : 1e6) + lanesOf(placed) * 1000 + depth };
  };
  const all = [...marks.keys()];
  let best = attempt(all.map(() => false));
  const consider = (turned: boolean[]) => {
    const next = attempt(turned);
    if (next.score >= best.score) return false;
    best = next;
    return true;
  };
  for (const from of all) for (const to of all.slice(from)) consider(all.map((i) => i >= from && i <= to));
  while (all.some((i) => consider(best.turned.map((t, j) => (j === i ? !t : t))))) { /* until nothing helps */ }
  return best.placed;
}
