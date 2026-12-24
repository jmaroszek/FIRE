import { describe, expect, it } from "vitest";
import { affordableSpending, verdictTone, waysForward } from "./verdict";
import type { SurfaceResult } from "./types";

const surface: SurfaceResult = {
  ages: [48, 50], spending_scales: [0.8, 1.0, 1.2], threshold: 0.9,
  matrix: [[0.96, 1.0], [0.7, 0.95], [0.3, 0.75]],
};

describe("affordableSpending", () => {
  it("interpolates to where success meets the target", () => {
    // success falls slowly at first and then fast, so 90% is well past a third of the way
    const { scale } = affordableSpending(surface, 50)!;
    expect(scale).toBeGreaterThan(1.05);
    expect(scale).toBeLessThan(1.1);
  });
  it("blends the two sampled ages around an in-between age", () => {
    const at = (age: number) => affordableSpending(surface, age)!.scale;
    expect(at(49)).toBeGreaterThan(at(48));
    expect(at(49)).toBeLessThan(at(50));
  });
  it("follows the S shape of success between two levels", () => {
    // 60% and 98% have odds of 0.41 and 3.89, so 90% (2.20) is just past halfway
    const steep = { ...surface, ages: [50], spending_scales: [0.8, 1], matrix: [[0.98], [0.6]] };
    expect(affordableSpending(steep, 50)!.scale).toBeCloseTo(0.8 + 0.2 * (3.892 - 2.197) / (3.892 - 0.405), 3);
  });
  it("says when the chart runs out rather than inventing a limit", () => {
    expect(affordableSpending({ ...surface, threshold: 0.7 }, 50)).toEqual({ scale: 1.2, capped: true });
    expect(affordableSpending({ ...surface, threshold: 0.99 }, 48)).toBeNull();
    expect(affordableSpending(surface, 60)).toBeNull();
    expect(affordableSpending(surface, 40)).toBeNull();
  });
});

describe("waysForward", () => {
  const base = { threshold: 0.9, retirementAge: 48 };
  it("offers both ways to reach the target", () => {
    expect(waysForward({ ...base, rate: 0.7, earliestAge: 50, spending: { scale: 0.857, capped: false } }))
      .toEqual([{ kind: "age", age: 50 }, { kind: "spend", scale: 0.85, capped: false }]);
  });
  it("offers the room in a plan that already meets it", () => {
    expect(waysForward({ ...base, rate: 0.95, earliestAge: 46, spending: { scale: 1.2, capped: true } }))
      .toEqual([{ kind: "age", age: 46 }, { kind: "spend", scale: 1.2, capped: true }]);
    expect(waysForward({ ...base, rate: 0.95, earliestAge: 48, spending: { scale: 1.004, capped: false } })).toEqual([]);
  });
  it("offers nothing when no age works or the answer is not known yet", () => {
    expect(waysForward({ ...base, rate: 0.2, earliestAge: null, spending: null })).toEqual([]);
    expect(waysForward({ ...base, rate: 0.2, earliestAge: undefined, spending: undefined })).toEqual([]);
  });
});

it("grades a rate against the target", () => {
  expect([0.9, 0.85, 0.5].map((r) => verdictTone(r, 0.9))).toEqual(["good", "close", "short"]);
});
