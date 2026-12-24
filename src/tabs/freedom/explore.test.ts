import { describe, expect, it } from "vitest";
import type { Scenario, SensitivityResult, SurfaceResult } from "../../types";
import { oddsOf, rateOf } from "../../verdict";
import { agesOfTheTrade, agesThatMatter, leversOf, spendTimes, spendingLimit, successAt, whenItFails } from "./explore";

const surface: SurfaceResult = {
  ages: [48, 50, 52], spending_scales: [0.8, 1, 1.2], threshold: 0.9,
  matrix: [[0.8, 1, 1], [0.5, 0.95, 1], [0.1, 0.75, 1]],
};

describe("agesThatMatter", () => {
  const ages = Array.from({ length: 39 }, (_, i) => 32 + i);
  const success = ages.map((a) => (a < 44 ? 0 : a > 54 ? 1 : (a - 43) / 12));
  it("drops the flat ends of the curve", () => {
    expect(agesThatMatter(ages, success, [50])).toEqual([42, 56]);
  });
  it("always shows the planned age, and stays inside the ages that were tried", () => {
    expect(agesThatMatter(ages, success, [66])).toEqual([42, 68]);
    expect(agesThatMatter(ages, success, [80])[1]).toBe(70);
  });
  it("keeps a readable width when nothing changes", () => {
    const [lo, hi] = agesThatMatter(ages, ages.map(() => 0), [69]);
    expect([lo, hi]).toEqual([56, 70]);
  });
});

describe("successAt", () => {
  it("gives the simulated value on the grid, edges included", () => {
    expect(successAt(surface, 50, 1)).toBeCloseTo(0.95);
    expect(successAt(surface, 52, 1.2)).toBeCloseTo(1);
    expect(successAt(surface, 48, 0.8)).toBeCloseTo(0.8);
  });
  it("blends its neighbors in between, and stays at the edge outside", () => {
    expect(successAt(surface, 49, 1)).toBeCloseTo(rateOf((oddsOf(0.5) + oddsOf(0.95)) / 2));
    expect(successAt(surface, 50, 1.1)).toBeCloseTo(rateOf((oddsOf(0.95) + oddsOf(0.75)) / 2));
    expect(successAt(surface, 40, 1.2)).toBeCloseTo(0.1);
  });
  it("works for someone with one age left to try", () => {
    expect(successAt({ ...surface, ages: [66], matrix: [[1], [0.9], [0.8]] }, 66, 1.1)).toBeCloseTo(rateOf((oddsOf(0.9) + oddsOf(0.8)) / 2));
  });
});

describe("spendingLimit", () => {
  it("leaves out ages that never work and marks those that always do", () => {
    const limit = spendingLimit(surface, 0.9);
    expect(limit[0].age).toBeGreaterThan(48);
    expect(limit.find((p) => p.age === 50)!.scale).toBeGreaterThan(1);
    expect(limit[limit.length - 1]).toMatchObject({ age: 52, scale: 1.2, capped: true });
  });
  it("frames the ages where the answer turns", () => {
    const wide = { ...surface, ages: [40, 48, 50, 52, 66], matrix: [[0, 0.8, 1, 1, 1], [0, 0.5, 0.95, 1, 1], [0, 0.1, 0.75, 1, 1]] };
    expect(agesOfTheTrade(wide, 50)).toEqual([44, 55]);
  });
});

describe("spendTimes", () => {
  it("scales living costs and leaves medical ones alone", () => {
    const s = { expense_streams: [{ annual: 999, is_medical: false }, { annual: 500, is_medical: true }] } as unknown as Scenario;
    expect(spendTimes(s, 0.9).expense_streams.map((e) => e.annual)).toEqual([899, 500]);
    expect(spendTimes(s, 1)).toBe(s);
  });
});

describe("leversOf", () => {
  const entry = (param: string, low_success: number, high_success: number) =>
    ({ param, low_label: "", high_label: "", low_success, high_success, base_success: 0.88 });
  const data: SensitivityResult = { base_success: 0.88, delta: 0.1, entries: [
    entry("Stock Volatility", 0.88, 0.881), entry("Spending Level", 0.97, 0.65), entry("Retirement Age", 0.54, 0.96),
  ] };
  it("puts the largest first and sorts each into worse and better", () => {
    const { levers, barely } = leversOf(data, false);
    expect(levers.map((l) => l.name)).toEqual(["Retirement age", "Living costs"]);
    expect(levers[1]).toMatchObject({ worse: { change: "10% higher", success: 0.65 }, better: { change: "10% lower", success: 0.97 } });
    expect(barely).toEqual(["Stock swings"]);
  });
  it("leaves out the retirement age once retired", () => {
    expect(leversOf(data, true).levers.map((l) => l.name)).toEqual(["Living costs"]);
  });
});

describe("whenItFails", () => {
  const of = (ages: number[], counts: number[]) => whenItFails({ ages, counts, success_paths: 0, total_paths: 1000 });
  it("finds where most failures sit", () => {
    expect(of([53, 54, 55, 56, 80], [1, 20, 30, 20, 9])).toEqual([54, 55]);
  });
  it("says nothing when they are few or spread out", () => {
    expect(of([53, 80], [2, 3])).toBeNull();
    expect(of([50, 60, 70, 80, 90], [5, 5, 5, 5, 5])).toBeNull();
  });
});
