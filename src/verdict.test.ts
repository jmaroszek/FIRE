import { describe, expect, it } from "vitest";
import { affordableSpending, verdictAdvice, verdictTone } from "./verdict";
import type { SurfaceResult } from "./types";

const surface: SurfaceResult = {
  ages: [48, 50], spending_scales: [0.8, 1.0, 1.2], threshold: 0.9,
  matrix: [[0.96, 1.0], [0.7, 0.95], [0.3, 0.75]],
};

describe("affordableSpending", () => {
  it("interpolates to where success meets the target", () => {
    expect(affordableSpending(surface, 50)!.scale).toBeCloseTo(1.05);
  });
  it("blends the two sampled ages around an in-between age", () => {
    // 49: 0.98, 0.825, 0.525 -> crosses 0.9 at 0.8 + 0.2 * 0.08 / 0.155
    expect(affordableSpending(surface, 49)!.scale).toBeCloseTo(0.8 + (0.2 * 0.08) / 0.155);
  });
  it("says when the chart runs out rather than inventing a limit", () => {
    expect(affordableSpending({ ...surface, threshold: 0.7 }, 50)).toEqual({ scale: 1.2, capped: true });
    expect(affordableSpending({ ...surface, threshold: 0.99 }, 48)).toBeNull();
    expect(affordableSpending(surface, 60)).toBeNull();
    expect(affordableSpending(surface, 40)).toBeNull();
  });
});

describe("verdictAdvice", () => {
  const base = { threshold: 0.9, retirementAge: 48 };
  it("offers both ways to reach the target", () => {
    expect(verdictAdvice({ ...base, rate: 0.7, earliestAge: 50, spending: { scale: 0.85, capped: false } }))
      .toBe("To reach the 90% target, retire at 50, or spend about 15% less.");
  });
  it("describes the room in a plan that already meets it", () => {
    expect(verdictAdvice({ ...base, rate: 0.95, earliestAge: 46, spending: { scale: 1.2, capped: true } }))
      .toBe("You could retire as early as 46, or spend at least 20% more, and still meet it.");
    expect(verdictAdvice({ ...base, rate: 0.95, earliestAge: 48, spending: null })).toBeNull();
  });
  it("tells no-age-works apart from not-known-yet", () => {
    expect(verdictAdvice({ ...base, rate: 0.2, earliestAge: null, spending: null }))
      .toBe("No retirement age through 70 reaches the 90% target.");
    expect(verdictAdvice({ ...base, rate: 0.2, earliestAge: undefined, spending: undefined })).toBeNull();
  });
});

it("grades a rate against the target", () => {
  expect([0.9, 0.85, 0.5].map((r) => verdictTone(r, 0.9))).toEqual(["good", "close", "short"]);
});
