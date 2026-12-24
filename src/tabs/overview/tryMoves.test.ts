import { describe, expect, it } from "vitest";
import type { LeverMove, LeversResult, Scenario } from "../../types";
import { effectOf, movesToShow } from "./tryMoves";

const base = (success: number, age: number | null): LeversResult =>
  ({ base_success: success, base_earliest_age: age, locked_savings: false, moves: null });
const move = (from: LeversResult, success: number, age: number | null): LeverMove =>
  ({ id: "m", label: "Move", success, delta: success - from.base_success, earliest_age: age, scenario: {} as Scenario });

describe("effectOf", () => {
  const near = base(0.88, 51);
  it("leads with the date", () => {
    expect(effectOf(move(near, 0.95, 49), near, 0.9)).toBe("2 years sooner");
    expect(effectOf(move(near, 0.95, 50), near, 0.9)).toBe("1 year sooner");
    expect(effectOf(move(base(0.2, null), 0.5, 68), base(0.2, null), 0.9)).toBe("Retire at 68");
  });
  it("says nothing about a move that hurts", () => {
    expect(effectOf(move(near, 0.8, 53), near, 0.9)).toBeNull();
    expect(effectOf(move(near, 0.86, 51), near, 0.9)).toBeNull();
  });
  it("shows the odds before and after when the date stays", () => {
    expect(effectOf(move(near, 0.93, 51), near, 0.9)).toBe("88% to 93%");
    expect(effectOf(move(near, 0.882, 51), near, 0.9)).toBeNull();
  });
  it("leaves out small gains once the plan meets its target", () => {
    const safe = base(0.95, 58);
    expect(effectOf(move(safe, 0.96, 58), safe, 0.9)).toBeNull();
    expect(effectOf(move(safe, 0.98, 58), safe, 0.9)).toBe("95% to 98%");
  });
});

describe("movesToShow", () => {
  it("is empty while the moves are still being tried", () => {
    expect(movesToShow(base(0.88, 51), 0.9)).toEqual([]);
  });
});
