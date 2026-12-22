import { describe, expect, it } from "vitest";
import { planChanges, runName } from "./planDiff";
import type { Scenario } from "./types";

const plan = (patch: object = {}) => ({
  retirement_age: 60, expense_streams: [{ annual: 40_000 }], medical_streams: [], income_streams: [],
  income: { gross_salary: 80_000 }, accounts: [{ balance: 100_000 }], allocation: { stocks: 0.8 },
  social_security: { claiming_age: 67 }, withdrawal_policy: {}, conversion_rule: { kind: "none" },
  spending_strategy: { kind: "constant_dollar" }, ...patch,
}) as unknown as Scenario;

describe("runName", () => {
  it("names a run by what changed", () => {
    expect(runName("Mine", plan(), null)).toBe("Mine, retire at 60");
    expect(runName("Mine", plan({ expense_streams: [{ annual: 36_000 }] }), plan())).toBe("Mine, spending −10%");
    expect(runName("Mine", plan({ retirement_age: 58, income: { gross_salary: 88_000 }, allocation: { stocks: 1 } }), plan()))
      .toBe("Mine, retire at 58, pay +10%");
    expect(runName("Mine", plan(), plan())).toBe("Mine, retire at 60");
  });

  it("sees the smaller decisions too", () => {
    expect(planChanges(plan(), plan({
      income_streams: [{ annual: 20_000 }], social_security: { claiming_age: 70 },
      withdrawal_policy: { early_access: "rule_of_55" }, conversion_rule: { kind: "fixed" },
    }))).toEqual(["added other income", "claim at 70", "Rule of 55", "new Roth conversions"]);
  });
});
