import { describe, it, expect } from "vitest";
import { fmtChance, fmtInput, fmtMoney, fmtMove, fmtPct, fmtShort, parseInput, planFileName, stepInput } from "./format";

describe("fmtMoney", () => {
  it("formats whole dollars with grouping", () => {
    expect(fmtMoney(1234)).toBe("$1,234");
    expect(fmtMoney(0)).toBe("$0");
  });
  it("rounds to the requested digits", () => {
    expect(fmtMoney(1234.56, 2)).toBe("$1,234.56");
    expect(fmtMoney(1234.56)).toBe("$1,235");
  });
  it("renders an em dash for null / non-finite", () => {
    expect(fmtMoney(null)).toBe("—");
    expect(fmtMoney(undefined)).toBe("—");
    expect(fmtMoney(NaN)).toBe("—");
    expect(fmtMoney(Infinity)).toBe("—");
  });
});

describe("fmtPct", () => {
  it("scales a fraction to a percent", () => {
    expect(fmtPct(0.05)).toBe("5.0%");
    expect(fmtPct(0.1234, 2)).toBe("12.34%");
  });
  it("renders an em dash for null / non-finite", () => {
    expect(fmtPct(null)).toBe("—");
    expect(fmtPct(NaN)).toBe("—");
  });
});

describe("fmtShort", () => {
  it("keeps one decimal and puts the minus sign first", () => {
    expect([950, 38_500, 1_200_000, 14_300_000, -41_500].map(fmtShort)).toEqual(["$950", "$38.5k", "$1.2M", "$14.3M", "-$41.5k"]);
  });
});

describe("numeric inputs", () => {
  it("groups thousands and keeps decimals", () => {
    expect([110000, 9500, 0.65, -12500, 12345.5].map(fmtInput))
      .toEqual(["110,000", "9,500", "0.65", "-12,500", "12,345.5"]);
  });
  it("reads what people type or paste, and waits on half-typed numbers", () => {
    expect(["$1,250,000", " 42 ", ".5", "7.", "-35"].map(parseInput)).toEqual([1250000, 42, 0.5, 7, -35]);
    expect(["", "-", ".", "12abc", "1.2.3"].map(parseInput)).toEqual([null, null, null, null, null]);
  });
  it("steps cleanly inside the limits", () => {
    expect(stepInput(0.65, 1, { step: 0.05 })).toBe(0.7);
    expect(stepInput(105, 1, { max: 105 })).toBe(105);
    expect(stepInput(200, -1, { step: 500, min: 0 })).toBe(0);
  });
});

describe("planFileName", () => {
  it("matches what the server stores", () => {
    expect(planFileName(" Age 45, (frugal) ")).toBe("Age 45 frugal");
    expect(planFileName("?!")).toBe("");
  });
});

it("never rounds a chance up to certain or down to none", () => {
  expect([1, 0.997, 0.94, 0.002, 0].map(fmtChance)).toEqual(["100%", "over 99%", "94%", "under 1%", "0%"]);
});

describe("fmtMove", () => {
  it("says how far a rate moved in points", () => {
    expect(fmtMove(-0.173)).toBe("17.3 points lower");
    expect(fmtMove(0.02)).toBe("2.0 points higher");
    expect(fmtMove(-0.0001)).toBe("no change");
  });
});
