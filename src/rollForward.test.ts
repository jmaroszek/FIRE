import { describe, it, expect } from "vitest";
import type { Scenario } from "./types";
import { rollForward, yearsBehind } from "./rollForward";

function plan(): Scenario {
  return {
    profile: { birth_year: 1996, horizon_age: 90 },
    sim: { start_year: 2026, legacy_target: 0 },
    retirement_age: 31,
    inflation: { mean: 0.03 },
    income: { gross_salary: 100_000, bonus: 10_000, real_growth: 0.05, growth_mode: "nominal" },
    income_streams: [
      { name: "Rent", annual: 10_000, real_growth: 0.01, growth_mode: "real" },
      { name: "Later", annual: 10_000, start_age: 50, real_growth: 0.05, growth_mode: "real" },
    ],
    expense_streams: [
      { name: "Living", annual: 40_000, inflates: true, extra_inflation: 0 },
      { name: "Fixed lease", annual: 5_000, inflates: false, extra_inflation: 0 },
    ],
    medical_streams: [{ name: "Medical", annual: 1_000, inflates: true, extra_inflation: 0.02 }],
    liabilities: [
      { name: "Car", balance: 10_000, interest_rate: 0.05, annual_payment: 6_000 },
      { name: "Future", balance: 50_000, interest_rate: 0.05, annual_payment: 6_000, start_age: 40 },
    ],
    events: [{ kind: "one_time_flow", name: "Trip", age: 45, amount: 10_000 }],
    waterfall: [{ account: "taxable", kind: "fixed", amount: 1_000 }],
    waterfall_schedule: [],
    accounts: [{ type: "taxable", balance: 50_000 }],
    withdrawal_policy: { cash_buffer: 10_000, custom_top: 0 },
    conversion_rule: { kind: "none", annual_amount: 0 },
    social_security: { monthly_at_fra: 2_000, prior_avg_earnings: 0, recorded_earnings: { 29: 90_000 } },
    hsa: { cash_buffer: 0 },
    aca: { benchmark_annual: 0, actual_annual: 0, fpl_base_single: 0 },
    irmaa: { brackets: [] },
  } as unknown as Scenario;
}

describe("rollForward", () => {
  it("leaves a current plan alone", () => {
    const s = plan();
    expect(yearsBehind(s, 2026)).toBe(0);
    expect(rollForward(s, 2026)).toBe(s);
  });

  it("restates dollars and applies the expected raises", () => {
    const r = rollForward(plan(), 2028);
    expect(r.sim.start_year).toBe(2028);
    expect(r.income.gross_salary).toBe(110_250); // two 5% nominal raises
    expect(r.income_streams[0].annual).toBe(Math.round(10_000 * (1.01 * 1.03) ** 2));
    expect(r.income_streams[1].annual).toBe(10_609); // not started: inflation only
    expect(r.expense_streams[0].annual).toBe(Math.round(40_000 * 1.03 ** 2));
    expect(r.expense_streams[1].annual).toBe(5_000);
    expect(r.medical_streams[0].annual).toBe(Math.round(1_000 * (1.03 * 1.02) ** 2));
    expect(r.events[0].amount).toBe(10_609);
  });

  it("amortizes current loans and leaves balances and future loans for the user", () => {
    const r = rollForward(plan(), 2027);
    expect(r.liabilities[0].balance).toBe(4_500);
    expect(r.liabilities[1].balance).toBe(50_000);
    expect(r.accounts[0].balance).toBe(50_000);
  });

  it("adds the working years that passed to the Social Security record", () => {
    const r = rollForward(plan(), 2028); // retired at 31, so only age 30 was worked
    expect(r.social_security.recorded_earnings).toEqual({ 29: 95_481, 30: 116_699 });
  });
});
