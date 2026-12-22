import { describe, it, expect } from "vitest";
import type { Scenario } from "./types";
import { annualPayment } from "./housing";
import { DEFAULT_PARTNER } from "./partner";
import { DEFAULT_HOUSING } from "./types";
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

  it("keeps job changes that happened in the years that passed", () => {
    const s = plan();
    s.retirement_age = 60;
    s.income = { ...s.income, real_growth: 0, growth_mode: "real", bonus: 0, employer_match_pct: 0 };
    const mix = { stocks: 0.6, bonds: 0.4, cash: 0 };
    s.events = [
      { kind: "regime_change", name: "New Salary", age: 31, amount: 0,
        overrides: { gross_salary: 150_000, employer_match_pct: 0.05, allocation: mix } },
      { kind: "regime_change", name: "Next Raise", age: 33, amount: 0, overrides: { gross_salary: 170_000 } },
    ];
    s.allocation_schedule = [{ start_age: 25, allocation: { stocks: 1, bonds: 0, cash: 0 } },
      { start_age: 50, allocation: { stocks: 0.5, bonds: 0.5, cash: 0 } }];
    const r = rollForward(s, 2029); // now 33: the raise at 33 is still an event
    expect(r.income.gross_salary).toBe(Math.round(150_000 * 1.03 ** 3));
    expect(r.income.employer_match_pct).toBe(0.05);
    expect(r.allocation).toEqual(mix);
    expect(r.allocation_schedule?.map((seg) => seg.start_age)).toEqual([50]);
    const record = r.social_security.recorded_earnings!;
    expect([record[30], record[31]]).toEqual([100_000, 150_000].map((v) => Math.round(v * 1.03 ** 3)));
  });

  it("starts loans and income that began in the years that passed", () => {
    const s = plan();
    s.liabilities = [{ name: "Car", balance: 30_000, interest_rate: 0.05, annual_payment: 11_016, start_age: 31 }];
    s.income_streams = [{ ...s.income_streams[1], start_age: 31 }];
    const r = rollForward(s, 2029);
    expect(r.liabilities[0].balance).toBe(10_492);
    expect(r.income_streams[0].annual).toBe(Math.round(10_000 * 1.05 ** 2 * 1.03 ** 3));
  });

  it("turns a home bought in the years that passed into one already owned", () => {
    const housing = { ...DEFAULT_HOUSING, enabled: true, purchase_age: 31, home_price: 300_000 };
    // the plan starts at 30, so the first payment falls in the year after buying, at 32
    const s = rollForward({ ...plan(), housing }, 2029).housing!;
    const price = 300_000 * 1.03;
    const payment = annualPayment(price * 0.8, 0.065, 30);
    expect(s).toMatchObject({ owned: true, owned_payment: Math.round(payment), owned_purchase_price: Math.round(price) });
    expect(s.owned_balance).toBe(Math.round(price * 0.8 * 1.065 - payment));
    expect(rollForward({ ...plan(), housing }, 2027).housing!.owned).toBe(false);
  });

  it("gives the partner their raises and adds the years to their record", () => {
    const partner = { ...DEFAULT_PARTNER, enabled: true, birth_year: 1998, retirement_age: 30,
      income: { ...DEFAULT_PARTNER.income, gross_salary: 50_000, real_growth: 0.05 } };
    const p = rollForward({ ...plan(), partner }, 2029).partner!;
    expect(p.income.gross_salary).toBe(Math.round(50_000 * 1.05 ** 3));
    // paid at 28 and 29, in 2029 dollars, then retired at 30
    expect(p.social_security.recorded_earnings).toEqual({
      28: Math.round(50_000 * 1.03 ** 3), 29: Math.round(50_000 * 1.05 / 1.03 * 1.03 ** 3) });
  });
});
