// What a single year in the markets can look like under each choice on Assumptions. This is
// only the picture: the engine draws the years itself (engine/fire_engine/sampling.py).

import type { AssetParams, MarketHistory, Scenario } from "../../types";

/** Where returns come from. The engine stores it as a mode and a switch. */
export type Source = "history" | "shifted" | "own";

export const sourceOf = (s: Scenario): Source =>
  s.market.mode === "parametric" ? "own" : s.market.bootstrap_mean_shift ? "shifted" : "history";

export const fromSource = (source: Source): Pick<Scenario["market"], "mode" | "bootstrap_mean_shift"> =>
  ({ mode: source === "own" ? "parametric" : "bootstrap", bootstrap_mean_shift: source === "shifted" });

/** The returns the picture covers, the same for every row so that rows can be compared. */
export const FROM = -0.45;
export const TO = 0.65;
const STEP = 0.005;
const GRID = Array.from({ length: Math.round((TO - FROM) / STEP) + 1 }, (_, i) => FROM + i * STEP);

export interface Spread {
  /** The average yearly growth, and how far a typical year lands from it. */
  mean: number;
  swing: number;
  /** Two years in three fall between these. */
  low: number;
  high: number;
  /** How common each return is, from 0 to 1 for the most common one. */
  shape: { at: number; height: number }[];
  /** The real years, when there are any. */
  years?: { year: number; value: number }[];
}

const average = (v: number[]) => v.reduce((a, b) => a + b, 0) / v.length;
/** Average growth a year: the steady rate that ends in the same place. */
export const growth = (v: number[]) => Math.expm1(average(v.map(Math.log1p)));

const scaled = (heights: number[]) => {
  const top = Math.max(...heights, 1e-9);
  return GRID.map((at, i) => ({ at, height: heights[i] / top }));
};

/** A sorted list's value at a share of the way through it. */
function quantile(sorted: number[], q: number): number {
  const at = q * (sorted.length - 1);
  const i = Math.floor(at);
  return sorted[i] + (sorted[Math.min(i + 1, sorted.length - 1)] - sorted[i]) * (at - i);
}

/** Years that happened, smoothed into a curve. */
export function fromYears(years: number[], values: number[]): Spread {
  const mid = average(values);
  const sorted = [...values].sort((a, b) => a - b);
  const swing = Math.sqrt(average(values.map((v) => (v - mid) ** 2)));
  // wide enough that single years do not make bumps of their own
  const width = Math.max(swing * 0.28, STEP);
  return {
    mean: growth(values), swing,
    low: quantile(sorted, 1 / 6), high: quantile(sorted, 5 / 6),
    shape: scaled(GRID.map((x) => values.reduce((sum, v) => sum + Math.exp(-(((x - v) / width) ** 2) / 2), 0))),
    years: years.map((year, i) => ({ year, value: values[i] })),
  };
}

/** Years drawn at random around an average, as the engine draws them. */
export function fromAverage(mean: number, swing: number): Spread {
  if (swing <= 0) return { mean, swing: 0, low: mean, high: mean, shape: [] };
  const middle = Math.log1p(mean);
  const sigma = swing / (1 + mean);
  const at = (z: number) => Math.expm1(middle + z * sigma);
  return {
    mean, swing, low: at(-0.967), high: at(0.967),
    shape: scaled(GRID.map((x) => Math.exp(-(((Math.log1p(x) - middle) / sigma) ** 2) / 2) / (1 + x))),
  };
}

export interface Outlook { stocks: Spread; bonds: Spread; cash: Spread; inflation: Spread }

/** Each asset and inflation under the plan's choice, or null while history is still loading.
 *  `nominal` adds inflation back to the returns. */
export function outlook(s: Scenario, history: MarketHistory | null, nominal: boolean): Outlook | null {
  const { market, inflation } = s;
  const add = (real: number, prices: number) => (nominal ? (1 + real) * (1 + prices) - 1 : real);
  if (sourceOf(s) === "own") {
    const drawn = (a: AssetParams) => fromAverage(add(a.real_cagr, inflation.mean), a.vol);
    // one year carries into the next, so the years end up further apart than each shock
    const spread = inflation.sigma / Math.sqrt(1 - Math.min(inflation.persistence, 0.95) ** 2);
    return {
      stocks: drawn(market.stocks), bonds: drawn(market.bonds),
      cash: fromAverage(add(market.cash.real_cagr, inflation.mean), 0),
      inflation: fromAverage(inflation.mean, spread),
    };
  }
  if (!history) return null;
  const moved = (values: number[], target: number) => {
    const by = market.bootstrap_mean_shift ? (1 + target) / (1 + growth(values)) : 1;
    return fromYears(history.years, values.map((v, i) => add((1 + v) * by - 1, history.inflation[i])));
  };
  return {
    stocks: moved(history.stock_real, market.stocks.real_cagr),
    bonds: moved(history.bond_real, market.bonds.real_cagr),
    cash: fromAverage(add(market.cash.real_cagr, growth(history.inflation)), 0),
    inflation: fromYears(history.years, history.inflation),
  };
}

/** The success rate if the money had to last to each age. The comparison comes from its own
 *  run, so it is moved to agree with the plan's rate at the plan's own age. */
export function oddsByAge(found: { cutoffs: number[]; success: Record<string, number> }, plan: number, rate: number): Map<number, number> {
  const { cutoffs } = found;
  const at = (age: number) => found.success[String(age)];
  const after = cutoffs.findIndex((c) => c >= plan);
  const next = cutoffs[after < 0 ? cutoffs.length - 1 : after];
  const before = cutoffs[after < 0 ? cutoffs.length - 1 : Math.max(after - 1, 0)];
  const own = next === before ? at(next) : at(before) + (at(next) - at(before)) * ((plan - before) / (next - before));
  const odds = new Map(cutoffs.map((c) => [c, Math.min(Math.max(at(c) + rate - own, 0), 1)]));
  odds.set(plan, rate);
  return new Map([...odds].sort((a, b) => a[0] - b[0]));
}
