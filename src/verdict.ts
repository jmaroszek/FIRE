// The plan's answer in words: does it meet the target, and what would change that.
// Pure, so the wording logic is testable without a page.

import type { SurfaceResult } from "./types";

/** Success at any spending level for one retirement age, read off the success
 *  surface. The surface samples every other age, so blend the two neighbors. */
function successBySpending(surface: SurfaceResult, age: number): number[] | null {
  const { ages, matrix } = surface;
  const hi = ages.findIndex((a) => a >= age);
  if (hi < 0) return null;
  if (ages[hi] === age) return matrix.map((row) => row[hi]);
  if (hi === 0) return null;
  const w = (age - ages[hi - 1]) / (ages[hi] - ages[hi - 1]);
  return matrix.map((row) => row[hi - 1] * (1 - w) + row[hi] * w);
}

/** The highest spending level (1 = the plan) that still meets the target at this
 *  retirement age. `capped` means even the largest level on the surface does.
 *  Null when no level on the surface meets it, or the age is off the chart. */
export function affordableSpending(
  surface: SurfaceResult, age: number,
): { scale: number; capped: boolean } | null {
  const success = successBySpending(surface, age);
  if (!success) return null;
  const rows = surface.spending_scales
    .map((scale, i) => ({ scale, success: success[i] }))
    .sort((a, b) => a.scale - b.scale);
  if (!rows.length || rows[0].success < surface.threshold) return null;
  for (let i = 1; i < rows.length; i++) {
    if (rows[i].success >= surface.threshold) continue;
    const [lo, hi] = [rows[i - 1], rows[i]];
    const w = (lo.success - surface.threshold) / (lo.success - hi.success);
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

/** What would close the gap, or how much room there is. Null until something is known. */
export function verdictAdvice(input: {
  rate: number; threshold: number; retirementAge: number;
  /** Earliest age that meets the target; null when none does, undefined while unknown. */
  earliestAge: number | null | undefined;
  spending: { scale: number; capped: boolean } | null | undefined;
}): string | null {
  const { rate, threshold, retirementAge, earliestAge, spending } = input;
  const target = `${Math.round(threshold * 100)}% target`;
  const change = spending ? Math.round(Math.abs(spending.scale - 1) * 100) : 0;

  if (rate >= threshold) {
    const room = [];
    if (earliestAge != null && earliestAge < retirementAge) room.push(`retire as early as ${earliestAge}`);
    if (spending && spending.scale > 1 && change > 0) {
      room.push(`spend ${spending.capped ? "at least" : "about"} ${change}% more`);
    }
    return room.length ? `You could ${room.join(", or ")}, and still meet it.` : null;
  }
  const fixes = [];
  if (earliestAge != null && earliestAge > retirementAge) fixes.push(`retire at ${earliestAge}`);
  if (spending && spending.scale < 1 && change > 0) fixes.push(`spend about ${change}% less`);
  if (fixes.length) return `To reach the ${target}, ${fixes.join(", or ")}.`;
  if (earliestAge === null) return `No retirement age through 70 reaches the ${target}.`;
  return null;
}
