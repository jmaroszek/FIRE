import { describe, expect, it } from "vitest";
import type { MarketHistory, Scenario } from "../../types";
import { fromAverage, fromSource, fromYears, growth, oddsByAge, outlook, sourceOf } from "./returns";

const HISTORY: MarketHistory = {
  years: [2000, 2001, 2002, 2003], stock_real: [0.2, -0.3, 0.25, 0.1], bond_real: [0.02, 0.04, -0.01, 0.03],
  inflation: [0.03, 0.02, 0.01, 0.04],
};
const plan = (market: object, inflation = {}) => ({
  market: { mode: "bootstrap", bootstrap_mean_shift: false, stocks: { real_cagr: 0.05, vol: 0.17 },
    bonds: { real_cagr: 0.018, vol: 0.07 }, cash: { real_cagr: 0.005, vol: 0.01 }, ...market },
  inflation: { mean: 0.025, sigma: 0.01, persistence: 0.6, ...inflation },
}) as unknown as Scenario;

describe("where returns come from", () => {
  it("reads back each choice it writes", () => {
    for (const source of ["history", "shifted", "own"] as const) expect(sourceOf(plan(fromSource(source)))).toBe(source);
  });
});

describe("the picture of a year", () => {
  it("shows history as it was, whatever averages are entered", () => {
    const seen = outlook(plan({}), HISTORY, false)!;
    expect(seen.stocks.mean).toBeCloseTo(growth(HISTORY.stock_real), 10);
    expect(seen.stocks.years).toHaveLength(4);
  });
  it("moves history to the entered average and keeps its order", () => {
    const seen = outlook(plan({ bootstrap_mean_shift: true }), HISTORY, false)!;
    expect(seen.stocks.mean).toBeCloseTo(0.05, 10);
    expect(seen.stocks.years!.map((y) => y.value).indexOf(Math.min(...seen.stocks.years!.map((y) => y.value)))).toBe(1);
  });
  it("needs no history for my own averages", () => {
    const seen = outlook(plan({ mode: "parametric" }), null, false)!;
    expect(seen.stocks).toMatchObject({ mean: 0.05, swing: 0.17 });
    expect(outlook(plan({}), null, false)).toBeNull();
  });
  it("adds inflation back when asked", () => {
    expect(outlook(plan({ mode: "parametric" }), null, true)!.bonds.mean).toBeCloseTo(1.018 * 1.025 - 1, 10);
    expect(outlook(plan({}), HISTORY, true)!.bonds.years![0].value).toBeCloseTo(1.02 * 1.03 - 1, 10);
  });
  it("puts two years in three between low and high", () => {
    const drawn = fromAverage(0.05, 0.17);
    expect(drawn.low).toBeLessThan(0.05);
    expect(drawn.high).toBeGreaterThan(0.05);
    const lived = fromYears([1, 2, 3, 4, 5, 6, 7], [0, 0.01, 0.02, 0.03, 0.04, 0.05, 0.06]);
    expect(lived.low).toBeCloseTo(0.01, 10);
    expect(lived.high).toBeCloseTo(0.05, 10);
  });
  it("draws nothing that is not a number, even without swings", () => {
    expect(fromAverage(0.02, 0).shape).toEqual([]);
    expect(fromAverage(0.05, 0.17).shape.every((p) => Number.isFinite(p.height))).toBe(true);
  });
});

describe("how long the money lasts", () => {
  const found = { cutoffs: [85, 90, 95], success: { "85": 0.9, "90": 0.86, "95": 0.8 } };
  it("agrees with the plan's own rate at its own age", () => {
    expect([...oddsByAge(found, 90, 0.88)].map(([age, odds]) => [age, Number(odds.toFixed(3))]))
      .toEqual([[85, 0.92], [90, 0.88], [95, 0.82]]);
  });
  it("adds the plan's age when it is between two others, and never leaves 0 to 1", () => {
    const odds = oddsByAge(found, 88, 0.999);
    expect([...odds.keys()]).toEqual([85, 88, 90, 95]);
    expect(odds.get(88)).toBe(0.999);
    expect(odds.get(85)).toBe(1);
  });
  it("copes with a plan outside the ages compared", () => {
    expect(oddsByAge(found, 103, 0.7).get(95)).toBeCloseTo(0.7, 10);
    expect(oddsByAge(found, 80, 0.95).get(85)).toBeCloseTo(0.95, 10);
  });
});
