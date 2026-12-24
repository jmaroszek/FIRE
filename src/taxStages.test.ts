import { describe, expect, it } from "vitest";
import { sumOver, taxStages } from "./taxStages";

const ages = (from: number, to: number) => Array.from({ length: to - from + 1 }, (_, i) => from + i);

describe("taxStages", () => {
  it("splits a whole life where the income changes", () => {
    expect(taxStages(ages(33, 90), { retirement: 50, claiming: 67, required: 75 })).toEqual([
      { from: 33, to: 49, label: "Working" },
      { from: 50, to: 66, label: "Retired" },
      { from: 67, to: 74, label: "Social Security" },
      { from: 75, to: 90, label: "Required withdrawals" },
    ]);
  });

  it("starts at the stage someone is already in", () => {
    expect(taxStages(ages(70, 90), { retirement: 62, claiming: 67, required: 75 }).map((s) => [s.from, s.label]))
      .toEqual([[70, "Social Security"], [75, "Required withdrawals"]]);
  });

  it("leaves out what never comes", () => {
    expect(taxStages(ages(40, 60), { retirement: 50, claiming: 67, required: null }).map((s) => s.label))
      .toEqual(["Working", "Retired"]);
  });

  it("names one stage when two changes fall on the same age", () => {
    expect(taxStages(ages(40, 90), { retirement: 67, claiming: 67, required: null }))
      .toEqual([{ from: 40, to: 66, label: "Working" }, { from: 67, to: 90, label: "Social Security" }]);
  });

  it("keeps the order of someone who claims before they stop working", () => {
    expect(taxStages(ages(60, 90), { retirement: 68, claiming: 65, required: 75 }).map((s) => s.label))
      .toEqual(["Working", "Social Security", "Retired", "Required withdrawals"]);
  });
});

describe("sumOver", () => {
  it("adds up the years between two ages", () => {
    expect(sumOver([50, 51, 52, 53], [1, 2, 4, 8], 51, 52)).toBe(6);
  });
});
