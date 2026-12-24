import { describe, expect, it } from "vitest";
import { spreadLabels } from "../../components/charts/spreadLabels";
import { COMPARE_PALETTE, compareColor } from "../../constants";
import type { CompareSlot } from "../../store";
import type { Scenario, SimulateResult } from "../../types";
import { whatIfs } from "./AddPlan";
import { detailRows, differs, earliestAge, stretches } from "./derive";
import { headline, lastingLine, whenLine, worthLine } from "./insights";

const plan = (patch: Partial<Scenario> = {}): Scenario => ({
  profile: { birth_year: 1996, horizon_age: 90, state_tax_rate: 0 },
  sim: { start_year: 2026, n_paths: 500, seed: 1, success_threshold: 0.9, legacy_target: 0 },
  retirement_age: 50, accounts: [], income: { gross_salary: 100000 }, income_streams: [],
  expense_streams: [{ name: "Food", annual: 10005, essential: true }, { name: "Travel", annual: 5000, essential: false }],
  allocation: { stocks: 1, bonds: 0, cash: 0 },
  market: { stocks: { real_cagr: 0.05 }, bonds: { real_cagr: 0.01 }, cash: { real_cagr: 0 } },
  social_security: { claiming_age: 67, monthly_at_fra: 0, benefit_mode: "manual" },
  spending_strategy: { kind: "constant_dollar" }, guardrails: { enabled: false },
  ...patch,
} as unknown as Scenario);

const slot = (name: string, success: number, patch: Partial<Scenario> = {}, extra: { ends?: number; works?: number | null } = {}): CompareSlot => {
  const scenario = plan(patch);
  const works = extra.works === undefined ? scenario.retirement_age : extra.works;
  const ages = Array.from({ length: 60 }, (_, i) => 30 + i);
  return {
    id: name, name, color: COMPARE_PALETTE[0], description: "", scenario,
    sweep: { threshold: 0.9, sweep: Object.fromEntries(ages.filter((a) => a <= 70).map((a) => [a, works != null && a >= works ? 0.95 : 0.4])) },
    result: {
      success_rate: success, ages, years: ages.map((a) => a + 1996), survival_curve: [1, success],
      fan: { real: { p50: [0, extra.ends ?? 1_000_000] } }, expenses_median_real: ages.map(() => 15000),
      taxes_median_real: ages.map(() => 0), wages_median_real: ages.map(() => 0), ss_income_median_real: ages.map(() => 0),
      ending_balance: { real: [1, 2, 3] },
    } as unknown as SimulateResult,
  } as unknown as CompareSlot;
};

describe("a life in stretches", () => {
  it("runs from work to freedom", () => {
    expect(stretches(plan())).toEqual([{ from: 30, to: 50, stage: "work" }, { from: 50, to: 90, stage: "free" }]);
  });
  it("shows paid work after retiring, and leaves out rent", () => {
    const income = (name: string, ss_covered: boolean, end_age: number) => ({ name, annual: 20000, start_age: 50, end_age, ss_covered });
    const s = plan({ income_streams: [income("Café", true, 59), income("Rent", false, 90)] as Scenario["income_streams"] });
    expect(stretches(s)).toEqual([{ from: 30, to: 50, stage: "work" }, { from: 50, to: 60, stage: "part" }, { from: 60, to: 90, stage: "free" }]);
  });
  it("has no working years once retired", () => {
    expect(stretches(plan({ retirement_age: 25 }))).toEqual([{ from: 30, to: 90, stage: "free" }]);
  });
  it("counts a partner's pay after you stop", () => {
    // 55 for someone two years younger is 57 for you
    const partner = { enabled: true, birth_year: 1998, income: { gross_salary: 50000 }, retirement_age: 55, first_death: "none", social_security: { claiming_age: 67 } };
    expect(stretches(plan({ partner: partner as unknown as Scenario["partner"] }))[1]).toEqual({ from: 50, to: 57, stage: "part" });
  });
});

describe("the answer in words", () => {
  it("names who stops first and who is safest", () => {
    expect(headline([slot("A", 0.88), slot("B", 0.92, { retirement_age: 45 }), slot("C", 0.95, { retirement_age: 56 })]))
      .toBe("B retires first, at 45. C is the safest, at 95%.");
    expect(headline([slot("A", 0.88), slot("B", 0.92, { retirement_age: 45 })])).toBe("B retires first, at 45, and is also the safer, at 92%.");
  });
  it("does not make a winner of a tie", () => {
    expect(headline([slot("A", 0.9), slot("B", 0.905)])).toBe("Both are about as safe.");
    expect(headline([slot("A", 0.9)])).toBeNull();
  });
  it("lists the first ages that work, and those that never do", () => {
    expect(whenLine([slot("A", 0.9, {}, { works: 51 }), slot("B", 0.9, {}, { works: 45 }), slot("C", 0.9, {}, { works: null })]))
      .toBe("B meets the target from 45, A from 51. C does not by 70.");
    expect(whenLine([slot("A", 0.9, {}, { works: 51 }), slot("B", 0.9, {}, { works: 51 })])).toBe("A and B both meet the target from 51.");
    expect(whenLine([])).toBe("");
  });
  it("shortens a long list to its ends", () => {
    const many = [0.8, 0.85, 0.9, 0.95, 0.99].map((rate, i) => slot(`P${i}`, rate));
    expect(lastingLine(many)).toBe("The money lasts to the end in 99% of futures with P4, down to 80% with P0.");
  });
  it("says when plans end close together", () => {
    expect(worthLine([slot("A", 0.9, {}, { ends: 1_000_000 }), slot("B", 0.9, {}, { ends: 1_050_000 })])).toMatch(/close together/);
    expect(worthLine([slot("A", 0.9, {}, { ends: 1_000_000 }), slot("B", 0.9, {}, { ends: 3_000_000 })]))
      .toBe("A typical future ends with about $3M with B and $1M with A.");
  });
});

describe("the figures", () => {
  it("reads the earliest age off the sweep", () => {
    expect(earliestAge(slot("A", 0.9, {}, { works: 48 }))).toBe(48);
    expect(earliestAge(slot("A", 0.9, {}, { works: null }))).toBe("late");
    expect(earliestAge(slot("A", 0.9, { retirement_age: 20 }))).toBe("retired");
  });
  it("marks only the rows that differ", () => {
    const rows = detailRows([slot("A", 0.9), slot("B", 0.9, { retirement_age: 52 })])[0].rows;
    expect(rows.filter(differs).map((r) => r.label)).toEqual(["Retire at"]);
  });
  it("offers single changes and leaves the plan alone", () => {
    const s = plan();
    const less = whatIfs(s).find((w) => w.label === "Spend 10% less")!;
    expect(less.plan.expense_streams.map((x) => x.annual)).toEqual([9005, 4500]);
    expect(s.expense_streams[0].annual).toBe(10005);
    expect(whatIfs(plan({ retirement_age: 25 })).map((w) => w.label)).toEqual(["Spend 10% less", "Spend 10% more"]);
  });
});

describe("names and colors", () => {
  it("keeps labels apart and in order", () => {
    expect(spreadLabels([10, 10, 100], 18, 200)).toEqual([10, 28, 100]);
    const low = spreadLabels([195, 198, 199], 18, 200);
    expect(low).toEqual([164, 182, 200]);
  });
  it("gives runs saved with the old colors their place in the new palette", () => {
    expect(compareColor("#3fb950")).toBe("var(--series-2)");
    expect(compareColor("var(--series-4)")).toBe("var(--series-4)");
    expect(compareColor("")).toBe("");
  });
});
