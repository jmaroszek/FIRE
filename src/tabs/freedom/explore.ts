// The arithmetic behind the Freedom charts: which ages are worth drawing, how a plan does
// between the points that were simulated, and the plan that a spot on a chart stands for.
// Pure, so it is testable without a page.

import type { Scenario, SensitivityResult, SimulateResult, SurfaceResult, TornadoEntry } from "../../types";
import { affordableSpending, oddsOf, rateOf } from "../../verdict";

const clamp = (v: number, lo: number, hi: number) => Math.min(Math.max(v, lo), hi);

/** The stretch of `[first, last]` that holds every age in `keep`, with a little room around
 *  it and at least `least` years wide. */
function around(keep: number[], first: number, last: number, room: number, least: number): [number, number] {
  let lo = Math.max(first, Math.min(...keep) - room), hi = Math.min(last, Math.max(...keep) + room);
  const short = least - (hi - lo);
  if (short > 0) {
    lo = Math.max(first, lo - Math.ceil(short / 2));
    hi = Math.min(last, Math.max(hi, lo + least));
    lo = Math.max(first, Math.min(lo, hi - least));
  }
  return [lo, hi];
}

/** The ages where the answer changes. Before them no plan works, and after them every plan
 *  does, so a chart of all ages would be mostly flat line. */
export function agesThatMatter(ages: number[], success: number[], keep: number[]): [number, number] {
  const climbing = ages.filter((_, i) => success[i] > 0.01 && success[i] < 0.99);
  const [first, last] = [ages[0], ages[ages.length - 1]];
  return around([...climbing, ...keep.map((a) => clamp(a, first, last))], first, last, 2, 14);
}

/** Success at any retirement age and spending level inside the grid that was simulated. */
export function successAt(surface: SurfaceResult, age: number, scale: number): number {
  const place = (points: number[], v: number): [number, number] => {
    const at = clamp(v, points[0], points[points.length - 1]);
    const i = clamp(points.findIndex((p) => p > at) - 1, -1, points.length - 2);
    const lo = i < 0 ? points.length - 2 : i;
    return points.length < 2 ? [0, 0] : [lo, (at - points[lo]) / (points[lo + 1] - points[lo])];
  };
  const [col, x] = place(surface.ages, age);
  const [row, y] = place(surface.spending_scales, scale);
  const at = (r: number) => oddsOf(surface.matrix[r][col]) * (1 - x) + (x > 0 ? oddsOf(surface.matrix[r][col + 1]) * x : 0);
  // a point that was simulated keeps its own number, 100% included
  if (x === 0 && (y === 0 || y === 1)) return surface.matrix[row + y][col];
  if (x === 1 && (y === 0 || y === 1)) return surface.matrix[row + y][col + 1];
  return rateOf(at(row) * (1 - y) + (y > 0 ? at(row + 1) * y : 0));
}

/** The most that can be spent at each retirement age while success stays at `level`, as
 *  shares of the plan. Ages where even the lowest level fails are left out, and `capped`
 *  points sit on the top edge because the real limit is above it. */
export function spendingLimit(surface: SurfaceResult, level: number): { age: number; scale: number; capped: boolean }[] {
  const out: { age: number; scale: number; capped: boolean }[] = [];
  const [first, last] = [surface.ages[0], surface.ages[surface.ages.length - 1]];
  const steps = Math.round((last - first) * 10);
  for (let k = 0; k <= steps; k++) {
    const age = first + k / 10;
    const most = affordableSpending({ ...surface, threshold: level }, age);
    if (most) out.push({ age, ...most });
  }
  return out;
}

/** The ages over which spending more or less changes whether the plan works. */
export function agesOfTheTrade(surface: SurfaceResult, plan: number): [number, number] {
  const limit = spendingLimit(surface, surface.threshold);
  const [first, last] = [surface.ages[0], surface.ages[surface.ages.length - 1]];
  const turning = limit.filter((p) => !p.capped).map((p) => p.age);
  const [lo, hi] = around([...turning, clamp(plan, first, last)], first, last, 2, 10);
  return [Math.floor(lo), Math.ceil(hi)];
}

/** The plan with every living cost changed by the same share, now and in retirement.
 *  Medical costs, loans and children stay as they are, as they do in the simulation. */
export const spendTimes = (s: Scenario, scale: number): Scenario => (scale === 1 ? s : {
  ...s, expense_streams: s.expense_streams.map((e) => (e.is_medical ? e : { ...e, annual: Math.round(e.annual * scale) })),
});

export interface Lever {
  name: string;
  /** What the person decides, against what markets do. */
  yours: boolean;
  /** The start of a sentence about it, before "10% lower". */
  subject: string;
  worse: { change: string; success: number };
  better: { change: string; success: number };
}

const LEVERS: Record<string, { name: string; yours: boolean; less?: string; more?: string }> = {
  "Retirement Age": { name: "Retirement age", yours: true, less: "2 years earlier", more: "2 years later" },
  "Spending Level": { name: "Living costs", yours: true },
  "Starting Balances": { name: "Savings today", yours: true },
  "Stock Return": { name: "Stock returns", yours: false },
  "Bond Return": { name: "Bond returns", yours: false },
  "Stock Volatility": { name: "Stock swings", yours: false },
};
/** A move smaller than this is within the noise of the simulation. */
const BARELY = 0.005;

function leverOf(e: TornadoEntry, delta: number): Lever {
  const known = LEVERS[e.param] ?? { name: e.param, yours: false };
  const share = `${Math.round(delta * 100)}%`;
  const ends = [
    { change: known.less ?? `${share} lower`, success: e.low_success },
    { change: known.more ?? `${share} higher`, success: e.high_success },
  ].sort((a, b) => a.success - b.success);
  return { name: known.name, yours: known.yours, subject: known.less ? "Retiring" : known.name, worse: ends[0], better: ends[1] };
}

/** Each input that moves the result, largest first, and the names of those that barely do. */
export function leversOf(data: SensitivityResult, retired: boolean): { levers: Lever[]; barely: string[] } {
  const all = data.entries.filter((e) => !(retired && e.param === "Retirement Age"));
  const moves = (e: TornadoEntry) =>
    Math.max(Math.abs(e.low_success - data.base_success), Math.abs(e.high_success - data.base_success));
  const levers = all.map((e) => ({ size: moves(e), lever: leverOf(e, data.delta) })).sort((a, b) => b.size - a.size);
  return {
    levers: levers.filter((l) => l.size >= BARELY).map((l) => l.lever),
    barely: levers.filter((l) => l.size < BARELY).map((l) => l.lever.name),
  };
}

/** The shortest stretch of ages that holds at least 60% of the failures. Null when they are
 *  too few or too spread out to say. */
export function whenItFails(data: SimulateResult["age_at_ruin"]): [number, number] | null {
  const { ages, counts } = data;
  const total = counts.reduce((a, b) => a + b, 0);
  if (total < 10) return null;
  let best: [number, number] | null = null;
  for (let i = 0; i < ages.length; i++) {
    let held = 0;
    for (let j = i; j < ages.length; j++) {
      held += counts[j];
      if (held < total * 0.6) continue;
      if (!best || ages[j] - ages[i] < best[1] - best[0]) best = [ages[i], ages[j]];
      break;
    }
  }
  return best && best[1] - best[0] <= 12 ? best : null;
}
