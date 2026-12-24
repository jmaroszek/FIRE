import type { SimulateResult } from "../../types";

export interface YearFigures {
  income: number;
  spending: number;
  /** Null until the plan has been simulated, like what is saved. */
  tax: number | null;
  saved: number | null;
  /** Part of `saved` that an employer adds. */
  match: number;
  /** Saved as a share of income after tax. */
  savedShare: number | null;
  /** What income falls short by. Null when it covers the year. */
  drawn: number | null;
}

/** One year of the plan, `t` years from now. Income and spending come from the plan's inputs,
 *  tax and saving from the typical future. */
export function moneyIn(t: number, income: number[], spending: number[], result: SimulateResult | null): YearFigures {
  const tax = result?.taxes_median_real?.[t] ?? null;
  const short = spending[t] + (tax ?? 0) - income[t];
  const base = { income: income[t], spending: spending[t], tax };
  if (short > 0.5) return { ...base, saved: null, match: 0, savedShare: null, drawn: short };
  const invested = result ? Object.values(result.investing_real ?? {}).reduce((sum, years) => sum + (years?.[t] ?? 0), 0) : null;
  const saved = invested == null ? null : invested || -short;
  const takeHome = income[t] - (tax ?? 0);
  return { ...base, saved, match: result?.investing_real?.match?.[t] ?? 0, drawn: null,
    savedShare: saved != null && takeHome > 0 ? saved / takeHome : null };
}

/** Two or three round amounts to draw lines at, below `top`. */
export function moneyTicks(top: number): number[] {
  const size = 10 ** Math.floor(Math.log10(top));
  const step = [0.2, 0.5, 1, 2, 5].map((n) => n * size).find((n) => top / n < 4)!;
  const ticks = [];
  for (let v = step; v < top * 0.97; v += step) ticks.push(v);
  return ticks;
}
