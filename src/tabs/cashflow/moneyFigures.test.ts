import { describe, expect, it } from "vitest";
import type { SimulateResult } from "../../types";
import { moneyIn, moneyTicks } from "./moneyFigures";

const result = (taxes: number[], investing: Record<string, number[]>) =>
  ({ taxes_median_real: taxes, investing_real: investing }) as unknown as SimulateResult;

describe("one year of the plan", () => {
  it("counts everything put away, with the match, as a share of pay after tax", () => {
    const year = moneyIn(0, [120_000], [60_000], result([20_000], { trad: [25_000], roth: [15_000], match: [5_000] }));
    expect(year).toMatchObject({ tax: 20_000, saved: 45_000, match: 5_000, savedShare: 0.45, drawn: null });
  });

  it("draws spending and the tax on it from savings once income falls short", () => {
    const year = moneyIn(1, [120_000, 20_000], [60_000, 60_000], result([20_000, 6_000], { trad: [25_000, 0] }));
    expect(year).toMatchObject({ drawn: 46_000, saved: null, savedShare: null });
  });

  it("says nothing about tax or saving before the plan is simulated", () => {
    expect(moneyIn(0, [120_000], [60_000], null)).toMatchObject({ income: 120_000, tax: null, saved: null, drawn: null });
  });

  it("falls back to what is left over when nothing is invested", () => {
    expect(moneyIn(0, [80_000], [60_000], result([5_000], {})).saved).toBe(15_000);
  });
});

describe("lines on the money chart", () => {
  it("are round, few, and clear of the top", () => {
    expect(moneyTicks(215_000)).toEqual([100_000, 200_000]);
    expect(moneyTicks(170_000)).toEqual([50_000, 100_000, 150_000]);
    for (const top of [1, 900, 48_000, 1_250_000]) {
      const ticks = moneyTicks(top);
      expect(ticks.length).toBeGreaterThan(0);
      expect(ticks.length).toBeLessThan(5);
      expect(ticks[ticks.length - 1]).toBeLessThan(top);
    }
  });
});
