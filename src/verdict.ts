// The plan's answer: does it meet the target, and what would change that.
// Pure, so it is testable without a page.

import type { SurfaceResult } from "./types";

/** Success climbs in an S shape, so halfway between 60% and 98% is nearer 90% than 79%.
 *  Blending these odds, and not the rates, follows that shape. */
export const oddsOf = (rate: number): number => {
  const r = Math.min(Math.max(rate, 0.0005), 0.9995);
  return Math.log(r / (1 - r));
};
export const rateOf = (odds: number): number => 1 / (1 + Math.exp(-odds));

/** Success at any spending level for one retirement age, as odds, read off the success
 *  surface. The surface samples every other age, so blend the two neighbors. */
function successBySpending(surface: SurfaceResult, age: number): number[] | null {
  const { ages, matrix } = surface;
  const hi = ages.findIndex((a) => a >= age);
  if (hi < 0) return null;
  if (ages[hi] === age) return matrix.map((row) => oddsOf(row[hi]));
  if (hi === 0) return null;
  const w = (age - ages[hi - 1]) / (ages[hi] - ages[hi - 1]);
  return matrix.map((row) => oddsOf(row[hi - 1]) * (1 - w) + oddsOf(row[hi]) * w);
}

/** The highest spending level (1 = the plan) that still meets the target at this
 *  retirement age. `capped` means even the largest level on the surface does.
 *  Null when no level on the surface meets it, or the age is off the chart. */
export function affordableSpending(
  surface: SurfaceResult, age: number,
): { scale: number; capped: boolean } | null {
  const success = successBySpending(surface, age);
  if (!success) return null;
  const goal = oddsOf(surface.threshold);
  const rows = surface.spending_scales
    .map((scale, i) => ({ scale, success: success[i] }))
    .sort((a, b) => a.scale - b.scale);
  if (!rows.length || rows[0].success < goal) return null;
  for (let i = 1; i < rows.length; i++) {
    if (rows[i].success >= goal) continue;
    const [lo, hi] = [rows[i - 1], rows[i]];
    const w = (lo.success - goal) / (lo.success - hi.success);
    return { scale: lo.scale + w * (hi.scale - lo.scale), capped: false };
  }
  return { scale: rows[rows.length - 1].scale, capped: true };
}

export type Tone = "good" | "close" | "short";

/** Within ten points of the target is close; below that the plan needs a change. */
export function verdictTone(rate: number, threshold: number): Tone {
  if (rate >= threshold) return "good";
  return rate >= threshold - 0.1 ? "close" : "short";
}

/** A change to the plan that can be made with one press. */
export type Way = { kind: "age"; age: number } | { kind: "spend"; scale: number; capped: boolean };

/** What would bring the plan to its target, or what it leaves room for once there. An age
 *  of null means that none works, and undefined that it is not known yet. */
export function waysForward(input: {
  rate: number; threshold: number; retirementAge: number;
  earliestAge: number | null | undefined;
  spending: { scale: number; capped: boolean } | null | undefined;
}): Way[] {
  const { rate, threshold, retirementAge, earliestAge, spending } = input;
  const works = rate >= threshold;
  const ways: Way[] = [];
  if (earliestAge != null && (works ? earliestAge < retirementAge : earliestAge > retirementAge)) {
    ways.push({ kind: "age", age: earliestAge });
  }
  // whole percents, rounded down so that the plan still meets its target
  const scale = spending ? Math.floor(spending.scale * 100 + 1e-6) / 100 : 1;
  if (works ? scale > 1 : scale < 1) ways.push({ kind: "spend", scale, capped: spending!.capped });
  return ways;
}
