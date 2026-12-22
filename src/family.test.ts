import { describe, expect, it } from "vitest";
import { childAges, childCostsAt, collegeSavingUntil, newChild } from "./family";
import { rollForward } from "./rollForward";
import { averageSpending, followRetirement, priceLevelAt, setSpending } from "./timeline";
import type { Child, Scenario } from "./types";

const child = (over: Partial<Child> = {}): Child =>
  ({ name: "Sam", birth_year: 2028, annual_cost: 10_000, childcare_annual: 5_000, college_annual: 20_000, college_years: 4, ...over });
const plan = (over: Partial<Scenario> = {}) =>
  ({ profile: { birth_year: 1996, horizon_age: 90 }, sim: { start_year: 2026 }, retirement_age: 60, children: [child()], ...over }) as Scenario;

describe("children", () => {
  it("cost something from birth to the end of college, and childcare only until 5", () => {
    const s = plan();
    expect([31, 32, 36, 37, 49, 50, 53, 54].map((age) => childCostsAt(s, age)))
      .toEqual([0, 15_000, 15_000, 10_000, 10_000, 20_000, 20_000, 0]);
    expect(childAges(s, s.children![0])).toEqual({ home: [32, 49], college: [50, 53] });
  });

  it("have no college bar when nothing is paid toward it", () => {
    expect(childAges(plan(), child({ college_annual: 0 })).college).toBeNull();
  });

  it("are saved for until the youngest starts college, or until retirement", () => {
    expect(collegeSavingUntil(plan({ children: [child(), child({ birth_year: 2031 })] }))).toBe(52);
    expect(collegeSavingUntil(plan({ retirement_age: 45 }))).toBe(44);
    expect(collegeSavingUntil(plan({ children: [] }))).toBeNull();
  });

  it("get a name of their own", () => {
    expect(newChild(plan({ children: [child({ name: "Child" })] })).name).toBe("Child 2");
  });
});

describe("moves", () => {
  it("set the price level from their age until the next one, against today", () => {
    const moves = [{ name: "b", start_age: 60, spending_change: 0.1 }, { name: "a", start_age: 50, spending_change: -0.2 }];
    expect([49, 50, 60].map((age) => priceLevelAt(moves, age))).toEqual([1, 0.8, 1.1]);
  });

  it("follow the retirement age when tied to it", () => {
    const s = plan({ retirement_age: 62, relocations: [{ name: "Move", start_age: 60, starts_at_retirement: true, spending_change: 0 }] });
    expect(followRetirement(s).relocations![0].start_age).toBe(62);
  });
});

it("a plan brought up to date restates children's costs and leaves the college balance alone", () => {
  const base = JSON.parse(JSON.stringify({ ...plan(), inflation: { mean: 0.03 }, income: { gross_salary: 0, real_growth: 0, growth_mode: "real" },
    income_streams: [], expense_streams: [], medical_streams: [], liabilities: [], events: [], waterfall: [], withdrawal_policy: { cash_buffer: 0 },
    conversion_rule: { annual_amount: 0 }, social_security: { monthly_at_fra: 0 }, hsa: { cash_buffer: 0 },
    aca: { benchmark_annual: 0, actual_annual: 0, fpl_base_single: 0 }, irmaa: { brackets: [] },
    sim: { start_year: 2026, legacy_target: 0 }, college_savings: { balance: 1_000, contributed: null, annual_contribution: 1_000 } })) as Scenario;
  const later = rollForward(base, 2027);
  expect(later.children![0].annual_cost).toBe(10_300);
  expect(later.college_savings).toEqual({ balance: 1_000, contributed: null, annual_contribution: 1_030 });
});

describe("living costs after a move", () => {
  const cost = { id: "a", name: "Needs", annual: 80_000, inflates: true, extra_inflation: 0, is_medical: false, essential: true };
  const moved = plan({ expense_streams: [cost], relocations: [{ name: "Move", start_age: 60, spending_change: -0.2 }] });

  it("are shown at the prices where you live then", () => {
    expect(averageSpending(moved, 30, 59)).toBe(80_000);
    expect(averageSpending(moved, 60, 90)).toBe(64_000);
  });

  it("come to exactly what is typed for the phase", () => {
    const s = setSpending(moved, 60, 90, 50_000);
    expect(averageSpending(s, 60, 90)).toBeCloseTo(50_000, 0);
    expect(averageSpending(s, 30, 59)).toBe(80_000);
  });
});
