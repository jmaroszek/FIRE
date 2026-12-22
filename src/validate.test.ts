import { describe, it, expect } from "vitest";
import type { Scenario } from "./types";
import { validateScenario, hasErrors, placeOf } from "./validate";

// A minimal but internally-consistent scenario. validateScenario only reads the
// fields below, so we build just those and cast — keeping each test focused on
// the one field it perturbs. base() is clean (zero issues); tests clone + break.
function base(): Scenario {
  return {
    profile: { birth_year: 2000, horizon_age: 90 },
    sim: { start_year: 2026, n_paths: 2000, success_threshold: 0.9 },
    retirement_age: 45,
    allocation: { stocks: 0.6, bonds: 0.3, cash: 0.1 },
    allocation_schedule: [],
    waterfall_schedule: [],
    events: [],
    withdrawal_policy: { mode: "priority" },
    conversion_rule: { kind: "none" },
    social_security: { claiming_age: 67, haircut: 0.75 },
    income: { gross_salary: 110000 },
    accounts: [],
    income_streams: [],
    expense_streams: [],
    medical_streams: [],
  } as unknown as Scenario;
}

const clone = (s: Scenario): Scenario => structuredClone(s);
const fields = (s: Scenario) => validateScenario(s).map((i) => i.field);

describe("validateScenario", () => {
  it("passes a well-formed scenario", () => {
    expect(validateScenario(base())).toEqual([]);
  });

  it("flags an allocation that does not sum to 100%", () => {
    const s = clone(base());
    s.allocation = { stocks: 0.6, bonds: 0.3, cash: 0.2 };
    const issues = validateScenario(s);
    expect(hasErrors(issues)).toBe(true);
    expect(fields(s)).toContain("allocation");
  });

  it("flags a negative allocation component", () => {
    const s = clone(base());
    s.allocation = { stocks: 1.1, bonds: -0.1, cash: 0 };
    expect(fields(s)).toContain("allocation.bonds");
  });

  it("errors when retirement is past the horizon", () => {
    const s = clone(base());
    s.retirement_age = 95;
    const issues = validateScenario(s);
    expect(hasErrors(issues)).toBe(true);
    expect(fields(s)).toContain("retirement_age");
  });

  it("errors when the horizon is at or before the current age", () => {
    const s = clone(base());
    s.profile.horizon_age = 20; // start age is 26
    expect(fields(s)).toContain("profile.horizon_age");
  });

  it("accepts someone who is already retired", () => {
    const s = clone(base());
    s.retirement_age = 20;
    const issues = validateScenario(s);
    expect(issues).toEqual([]);
  });

  it("warns on a non-ascending glidepath", () => {
    const s = clone(base());
    s.allocation_schedule = [
      { start_age: 50, allocation: { stocks: 0.5, bonds: 0.4, cash: 0.1 } },
      { start_age: 40, allocation: { stocks: 0.4, bonds: 0.5, cash: 0.1 } },
    ];
    expect(fields(s)).toContain("allocation_schedule");
  });

  it("flags a per-pool mix that does not sum to 100%", () => {
    const s = clone(base());
    s.pool_allocations = { taxable: { stocks: 0.5, bonds: 0.3, cash: 0.1 } };
    const issues = validateScenario(s);
    expect(hasErrors(issues)).toBe(true);
    expect(fields(s)).toContain("pool_allocations.taxable");
  });

  it("accepts per-pool mixes left null (follow the global mix)", () => {
    const s = clone(base());
    s.pool_allocations = { taxable: null, roth: { stocks: 1, bonds: 0, cash: 0 } };
    expect(validateScenario(s)).toEqual([]);
  });

  it("warns on a non-ascending pool-allocation schedule", () => {
    const s = clone(base());
    s.pool_allocation_schedule = [
      { start_age: 50, pools: {} },
      { start_age: 40, pools: {} },
    ];
    expect(fields(s)).toContain("pool_allocation_schedule");
  });

  it("flags a bad mix inside a pool-allocation phase", () => {
    const s = clone(base());
    s.pool_allocation_schedule = [
      { start_age: 50, pools: { roth: { stocks: 0.9, bonds: 0.3, cash: 0 } } },
    ];
    expect(fields(s)).toContain("pool_allocation_schedule[0].pools.roth");
  });

  it("errors on a custom bracket ceiling with no amount", () => {
    const s = clone(base());
    s.conversion_rule = { kind: "fill_bracket", bracket_top: "custom" } as Scenario["conversion_rule"];
    const issues = validateScenario(s);
    expect(hasErrors(issues)).toBe(true);
    expect(fields(s)).toContain("conversion_rule.custom_top");
  });

  it("warns on a claiming age outside 62–70", () => {
    const s = clone(base());
    s.social_security.claiming_age = 75;
    expect(fields(s)).toContain("social_security.claiming_age");
  });

  it("errors on a non-positive path count", () => {
    const s = clone(base());
    s.sim.n_paths = 0;
    expect(hasErrors(validateScenario(s))).toBe(true);
  });

  it("warns on an expense stream that ends before it starts", () => {
    const s = clone(base());
    s.expense_streams = [
      { name: "Travel", annual: 5000, start_age: 60, end_age: 50 } as Scenario["expense_streams"][number],
    ];
    expect(fields(s)).toContain("expense_streams[0]");
  });

  it("warns when the Rule of 55 cannot apply", () => {
    const s = clone(base());
    s.withdrawal_policy.early_access = "rule_of_55";
    expect(fields(s)).toContain("withdrawal_policy.early_access");
    s.retirement_age = 56;
    expect(fields(s)).not.toContain("withdrawal_policy.early_access");
  });
});

describe("placeOf", () => {
  it("maps field paths to the tab their input lives on", () => {
    expect(placeOf("profile.birth_year")?.tab).toBe("assumptions");
    expect(placeOf("sim.n_paths")?.tab).toBe("assumptions");
    expect(placeOf("retirement_age")?.tab).toBe("cashflow");
    expect(placeOf("income_streams[2]")?.tab).toBe("cashflow");
    expect(placeOf("social_security.claiming_age")?.tab).toBe("cashflow");
    expect(placeOf("allocation_schedule[1].allocation")?.tab).toBe("accounts");
    expect(placeOf("pool_allocations.taxable")?.tab).toBe("accounts");
    expect(placeOf("conversion_rule.custom_top")?.tab).toBe("accounts");
    expect(placeOf("liabilities[Car Loan]")?.tab).toBe("accounts");
    expect(placeOf("aca.coverage_end_age")?.tab).toBe("healthcare");
    expect(placeOf("housing.sale_age")?.tab).toBe("housing");
    expect(placeOf("sim.n_paths")?.view).toBe("advanced");
    expect(placeOf("sim.legacy_target")?.view).toBe("you");
  });

  it("returns null for fields with no clear home", () => {
    expect(placeOf("unknown.thing")).toBeNull();
  });
});
