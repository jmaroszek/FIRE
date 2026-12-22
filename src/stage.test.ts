import { describe, expect, it } from "vitest";
import { yearsToRepay } from "./housing";
import { milestones } from "./milestones";
import { currentSpending, foundations, isRetired, shortBeforeRetiring, stageOf } from "./stage";
import type { Scenario, SimulateResult } from "./types";

const plan = (patch: Partial<Scenario> = {}): Scenario => ({
  sim: { start_year: 2026 },
  profile: { birth_year: 1996, horizon_age: 90 },
  retirement_age: 55,
  accounts: [{ type: "taxable", balance: 200_000 }],
  liabilities: [],
  expense_streams: [{ name: "Living", annual: 48_000 }],
  medical_streams: [],
  income: { employer_match_pct: 0 },
  waterfall: [],
  social_security: { monthly_at_fra: 2000, claiming_age: 67 },
  ...patch,
} as unknown as Scenario);

const card = { name: "Card", balance: 6000, interest_rate: 0.22, annual_payment: 2400 };
const loan = { name: "Student Loan", balance: 25_000, interest_rate: 0.045, annual_payment: 4000 };

describe("stageOf", () => {
  it("follows someone from debt to retirement", () => {
    expect(stageOf(plan({ accounts: [], liabilities: [card] }))).toBe("starting");
    expect(stageOf(plan())).toBe("building");
    expect(stageOf(plan({ retirement_age: 40 }))).toBe("near");
    expect(stageOf(plan({ retirement_age: 30 }))).toBe("retired");
    expect(isRetired(plan({ retirement_age: 31 }))).toBe(false);
  });

  it("counts only the spending and loans that apply today", () => {
    const s = plan({ expense_streams: [
      { name: "Now", annual: 100, end_age: 30 }, { name: "Later", annual: 900, start_age: 31 },
    ] as Scenario["expense_streams"] });
    expect(currentSpending(s)).toBe(100);
    expect(stageOf(plan({ liabilities: [{ ...loan, balance: 1e6, start_age: 40 }] }))).toBe("building");
  });
});

describe("foundations", () => {
  const byId = (s: Scenario, result: object | null = null) =>
    Object.fromEntries(foundations(s, result as SimulateResult | null).map((f) => [f.id, f]));

  it("flags thin savings, a missed match and expensive debt", () => {
    const f = byId(plan({
      accounts: [{ type: "cash", balance: 5000 }], liabilities: [loan, card],
      income: { gross_salary: 50_000, employer_match_pct: 0.04 } as Scenario["income"],
    }), { investing_real: { match: [500] },
      working_squeeze: { share: 0.2, first_age: 31, last_age: 33, median_penalty_real: 80 } });
    expect(f.match.detail).toContain("$500 of a possible $2,000");
    expect(f.tight.detail).toContain("between 31 and 33");
    expect([f.emergency.ok, f.match.ok, f.debt.ok]).toEqual([false, false, false]);
    expect(f.emergency.detail).toContain("1.3 months");
    expect(f.debt.detail).toContain("Card costs 22%");
  });

  it("leaves out what does not apply", () => {
    expect(Object.keys(byId(plan({ expense_streams: [] })))).toEqual([]);
    expect(byId(plan({ liabilities: [loan] })).debt.ok).toBe(true);
  });
});

describe("shortBeforeRetiring", () => {
  const run = (alive: number[]) => ({ survival_curve: alive, expenses_median_real: [50, 50, 50, 50],
    taxes_median_real: [11, 11, 11, 11], wages_median_real: [58, 58, 58, 0] }) as unknown as SimulateResult;

  it("uses planned spending when there was never any money to spend", () => {
    const s = plan({ retirement_age: 33 });
    const r = { ...run([0, 0, 0, 0]), wages_median_real: [30_000, 30_000, 30_000, 0] } as SimulateResult;
    expect(shortBeforeRetiring(s, r)).toEqual({ age: 30, gap: 18_011 });
  });

  it("finds spending ahead of pay, but not running out in retirement", () => {
    expect(shortBeforeRetiring(plan({ retirement_age: 33 }), run([1, 0, 0, 0]))).toEqual({ age: 31, gap: 3 });
    expect(shortBeforeRetiring(plan({ retirement_age: 33 }), run([1, 1, 1, 0]))).toBeNull();
    expect(shortBeforeRetiring(plan({ retirement_age: 30 }), run([0, 0, 0, 0]))).toBeNull();
  });
});

describe("milestones", () => {
  const result = (start: number, perYear: number): SimulateResult => ({
    fan: { real: { p50: Array.from({ length: 61 }, (_, i) => start + i * perYear) } },
    ss_income_median_real: Array(60).fill(24_000),
    rmd_schedule: [{ age: 75 }],
  } as unknown as SimulateResult);

  it("puts the turning points in order", () => {
    const got = milestones(plan({ liabilities: [loan] }), result(200_000, 50_000));
    expect(got.map((m) => [m.age, m.label])).toEqual([
      [31, "Net Worth $250,000"], [36, "Net Worth $500,000"], [38, "Loans Paid Off"],
      [55, "Retire"], [60, "Retirement Accounts Open"], [65, "Medicare Starts"],
      [67, "Claim Social Security"], [75, "Required Withdrawals Begin"],
    ]);
    expect(got.find((m) => m.major)?.detail).toContain("$1,450,000");
  });

  it("starts with getting out of debt", () => {
    const [first] = milestones(plan({ accounts: [], liabilities: [loan] }), result(-25_000, 5000));
    expect([first.age, first.label]).toEqual([35, "Own More Than You Owe"]);
  });

  it("shows only what is still ahead of someone retired", () => {
    const s = plan({ profile: { birth_year: 1956, horizon_age: 90 } as Scenario["profile"], retirement_age: 65 });
    expect(milestones(s, result(900_000, 0)).map((m) => m.label)).toEqual(["Required Withdrawals Begin"]);
  });

  it("counts the home with its mortgage, but not in what is saved", () => {
    const housing = { enabled: true, owned: true, home_price: 300_000, owned_balance: 20_000, owned_payment: 11_000,
      mortgage_rate: 0.04 } as Scenario["housing"];
    const r = { ...result(180_000, 0), net_worth_incl_home: { p50: Array(61).fill(480_000) },
      pool_medians_real: { cash: Array(61).fill(200_000) } } as SimulateResult;
    const got = milestones(plan({ housing }), r);
    expect(got[0]).toMatchObject({ age: 32, label: "Mortgage Paid Off" });
    expect(got.some((m) => m.label === "Buy A Home")).toBe(false);
    expect(got.find((m) => m.major)?.detail).toContain("$200,000 saved");
  });

  it("says nothing about a loan the payment never clears", () => {
    expect(yearsToRepay(10_000, 0.2, 1000)).toBe(Infinity);
    const s = plan({ liabilities: [{ ...card, annual_payment: 100 }] });
    expect(milestones(s, result(0, 0)).some((m) => m.label === "Loans Paid Off")).toBe(false);
  });
});
