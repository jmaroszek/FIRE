import { describe, expect, it } from "vitest";
import demo from "../docs/demo-plans/demo.json";
import { setShare } from "./components/MixEditor";
import { benefitsOf, moneyByYear, occurrences, payByYear } from "./planShape";
import {
  activeIn, addPhase, averageSpending, dragPart, endAt, followRetirement, lanesOf, moveTo, movePhase, moveSegment, newSegmentAge,
  phasesOf, retireAt, setPartEdge, setSpending, splitAge, splitItem, startAt, type Life, type Ranged,
} from "./timeline";
import type { ExpenseStream, FireEvent, Scenario } from "./types";

const life: Life = { now: 32, horizon: 90, retire: 50 };
const plan = (patch: Partial<Scenario> = {}): Scenario => ({ ...(demo as unknown as Scenario), ...patch });
const cost = (name: string, annual: number, ages: Ranged = {}) =>
  ({ id: name + (ages.start_age ?? ""), name, annual, inflates: true, extra_inflation: 0, is_medical: false, essential: true, ...ages }) as ExpenseStream;
const ages = (r: Ranged) => [r.start_age ?? null, r.end_age ?? null];

describe("ranges", () => {
  it("leaves out ages that mean today and the end of the plan", () => {
    expect(ages(startAt({}, 32, life))).toEqual([null, null]);
    expect(ages(endAt({ start_age: 40 }, 90, life))).toEqual([40, null]);
  });

  it("ties an end dropped on retirement, and only there", () => {
    expect(startAt({}, 50, life)).toMatchObject({ start_age: 50, starts_at_retirement: true });
    expect(endAt({}, 49, life)).toMatchObject({ end_age: 49, ends_at_retirement: true });
    expect(startAt({ start_age: 50, starts_at_retirement: true }, 51, life).starts_at_retirement).toBe(false);
    // someone already retired has no retirement to tie to
    expect(startAt<Ranged>({}, 50, { ...life, now: 50 }).starts_at_retirement).toBe(false);
  });

  it("never turns a range inside out", () => {
    expect(ages(startAt({ end_age: 40 }, 60, life))).toEqual([40, 40]);
    expect(ages(endAt({ start_age: 40 }, 35, life))).toEqual([40, 40]);
  });

  it("keeps its length when it is moved, and stops at the end of the plan", () => {
    expect(ages(moveTo({ start_age: 40, end_age: 44 }, 60, life))).toEqual([60, 64]);
    expect(ages(moveTo({ start_age: 40, end_age: 44 }, 89, life))).toEqual([86, null]);
  });

  it("follows the retirement age where it is tied", () => {
    const s = plan({ retirement_age: 55, expense_streams: [
      cost("Rent", 1, { end_age: 49, ends_at_retirement: true }), cost("Travel", 1, { start_age: 50, starts_at_retirement: true }),
      cost("Car", 1, { start_age: 50 }),
    ] });
    expect(followRetirement(s).expense_streams.map(ages)).toEqual([[null, 54], [55, null], [50, null]]);
    expect(followRetirement(plan())).toEqual(plan());
  });
});

describe("rows with several amounts", () => {
  const items = [cost("Food", 100, { end_age: 49 }), cost("Travel", 5), cost("Food", 80, { start_age: 50 })];
  const [food, travel] = lanesOf(items, life);

  it("puts one cost whose amount changes on one row", () => {
    expect(food.parts.map((p) => p.index)).toEqual([0, 2]);
    expect(travel.parts).toHaveLength(1);
    expect(lanesOf([cost("Food", 1), cost("Food", 2)], life)).toHaveLength(2);
  });

  it("moves the shared edge of two touching parts together", () => {
    const next = dragPart(items, food, 0, "end", 59, life);
    expect(ages(next[0])).toEqual([null, 59]);
    expect(ages(next[2])).toEqual([60, null]);
    expect(dragPart(items, food, 1, "start", 20, life)[2].start_age).toBe(33);
  });

  it("keeps an exact age that happens to be the retirement age untied when asked", () => {
    const next = setPartEdge(items, food, 1, "start", { start_age: 50, starts_at_retirement: false }, life);
    expect(next[2]).toMatchObject({ start_age: 50, starts_at_retirement: false });
    const tied = setPartEdge(items, food, 1, "start", { start_age: 50, starts_at_retirement: true }, life);
    expect(tied[2].starts_at_retirement).toBe(true);
  });

  it("splits a cost in two without changing any year", () => {
    const whole = [cost("Food", 100)];
    expect(splitAge(whole[0], life)).toBe(50);
    const parts = splitItem(whole, 0, 50, life);
    expect(parts.map(ages)).toEqual([[null, 49], [50, null]]);
    for (const age of [32, 49, 50, 90]) expect(parts.filter((p) => activeIn(p, age))).toHaveLength(1);
    expect(splitItem(whole, 0, 32, life)).toBe(whole);
  });
});

describe("phases", () => {
  const s = plan({ expense_streams: [cost("Food", 30_001), cost("Travel", 9_999, { start_age: 50, end_age: 74 })], life_phases: null });

  it("covers every year from today once", () => {
    const phases = phasesOf(s);
    expect(phases.map((p) => p.name)).toEqual(["Working", "Retired", "Later Years"]);
    expect(phases[0].start).toBe(32);
    phases.slice(1).forEach((p, i) => expect(p.start).toBe(phases[i].end + 1));
    expect(phases[2].end).toBe(90);
  });

  it("moves spending that began or ended on the line", () => {
    const moved = movePhase(s, 0, 80);
    expect(moved.life_phases).toEqual([{ name: "Later Years", start_age: 80 }]);
    expect(moved.expense_streams[1].end_age).toBe(79);
    expect(movePhase(s, 0, s.retirement_age)).toBe(s);
  });

  it("sets what one phase costs and leaves the others alone", () => {
    const next = setSpending(s, 50, 74, 30_000);
    expect(averageSpending(next, 50, 74)).toBe(30_000);
    expect(averageSpending(next, 32, 49)).toBe(30_001);
    expect(averageSpending(next, 75, 90)).toBe(30_001);
    expect(new Set(next.expense_streams.map((e) => e.id)).size).toBe(next.expense_streams.length);
    expect(averageSpending(setSpending(plan({ expense_streams: [] }), 50, 74, 20_000), 50, 74)).toBe(20_000);
  });

  it("adds a phase in the longest stretch", () => {
    expect(phasesOf(addPhase(s)).map((p) => p.name)).toEqual(["Working", "Retired", "New Phase", "Later Years"]);
  });
});

describe("changes to a setting", () => {
  const segments = [{ start_age: 40 }, { start_age: 60 }];
  it("stay between their neighbours, and tie to retirement", () => {
    expect(moveSegment(segments, 0, 75, life)[0].start_age).toBe(59);
    expect(moveSegment(segments, 1, 50, life)[1]).toMatchObject({ start_age: 50, starts_at_retirement: true });
  });
  it("offer retirement first, then the longest gap", () => {
    expect(newSegmentAge(segments, life)).toBe(50);
    expect(newSegmentAge([{ start_age: 50 }], life)).toBe(70);
    expect(newSegmentAge([], { now: 90, horizon: 90, retire: 60 })).toBeNull();
  });
});

describe("setShare", () => {
  it("always leaves 100% in all", () => {
    const mix = { stocks: 0.6, bonds: 0.3, cash: 0.1 };
    for (const key of ["stocks", "bonds", "cash"] as const) {
      for (const to of [0, 0.25, 1]) {
        const next = setShare(mix, key, to);
        expect(next[key]).toBeCloseTo(to);
        expect(next.stocks + next.bonds + next.cash).toBeCloseTo(1);
        expect(Math.min(next.stocks, next.bonds, next.cash)).toBeGreaterThanOrEqual(0);
      }
    }
  });
});

describe("the shape of a plan", () => {
  const flat = plan({
    income: { ...demo.income, gross_salary: 100_000, bonus: 0, real_growth: 0, growth_mode: "real" } as Scenario["income"],
    income_streams: [], medical_streams: [], liabilities: [], events: [], housing: undefined, ltc: undefined, partner: undefined,
    expense_streams: [cost("All", 40_000)],
    social_security: { ...demo.social_security, benefit_mode: "manual", monthly_at_fra: 2000, claiming_age: 67, haircut: 1 } as Scenario["social_security"],
  });

  it("pays until retirement and adds Social Security from the claiming age", () => {
    const { income, spending } = moneyByYear(flat, benefitsOf(flat, null));
    expect(income).toHaveLength(59);
    expect([income[0], income[17], income[18], income[34], income[35]]).toEqual([100_000, 100_000, 0, 0, 24_000]);
    expect(new Set(spending)).toEqual(new Set([40_000]));
  });

  it("applies raises after inflation, and new salaries from their year", () => {
    const events = [{ name: "New Job", kind: "regime_change", age: 40, overrides: { gross_salary: 150_000 } }] as unknown as FireEvent[];
    const pay = payByYear({ ...flat, events, income: { ...flat.income, real_growth: 0.02 } });
    expect(pay[1]).toBeCloseTo(102_000);
    expect(pay[8]).toBeCloseTo(150_000);
    expect(pay).toHaveLength(18);
  });

  it("puts costs and money received on the right side in each year they happen", () => {
    const car = { name: "Car", kind: "recurring_flow", age: 40, end_age: 60, interval_years: 10, amount: 20_000 } as unknown as FireEvent;
    const gift = { name: "Inheritance", kind: "one_time_flow", age: 45, amount: -50_000 } as unknown as FireEvent;
    expect(occurrences(flat, car)).toEqual([40, 50, 60]);
    const { income, spending } = moneyByYear({ ...flat, events: [car, gift] }, benefitsOf(flat, null));
    expect([spending[8], spending[9], spending[18]]).toEqual([60_000, 40_000, 60_000]);
    expect(income[13]).toBe(150_000);
  });

  it("brings a partner up to half of the larger benefit, less when it starts early", () => {
    const partner = (monthly_at_fra: number, claiming_age: number) => ({ ...flat, partner: { enabled: true, birth_year: flat.profile.birth_year,
      retirement_age: null, first_death: "none", income: flat.income,
      social_security: { ...flat.social_security, monthly_at_fra, claiming_age } } }) as unknown as Scenario;
    expect(benefitsOf(partner(0, 67), null)).toEqual({ own: 24_000, partner: 12_000 });
    expect(benefitsOf(partner(1500, 67), null).partner).toBe(18_000);
    // claiming early still waits for the other to claim before the top-up begins, here at 67
    expect(benefitsOf(partner(0, 62), null).partner).toBe(12_000);
  });
});

describe("retiring at another age", () => {
  const lines = (s: Scenario) => phasesOf(s).map((p) => [p.name, p.start]);

  it("pushes the phases it reaches along, in their order, with the costs that change there", () => {
    const s = plan({ retirement_age: 50, life_phases: [{ name: "Slow", start_age: 60 }, { name: "Later", start_age: 62 }],
      expense_streams: [cost("Trips", 5_000, { end_age: 59 })] });
    const later = retireAt(s, 64);
    expect(lines(later)).toEqual([["Working", 32], ["Retired", 64], ["Slow", 65], ["Later", 66]]);
    expect(later.expense_streams[0].end_age).toBe(64);
  });

  it("works on the default phases, and leaves alone the ones it does not reach", () => {
    expect(lines(retireAt(plan({ retirement_age: 50, life_phases: null }), 77))).toEqual([["Working", 32], ["Retired", 77], ["Later Years", 78]]);
    expect(lines(retireAt(plan({ retirement_age: 50, life_phases: null }), 60))).toEqual([["Working", 32], ["Retired", 60], ["Later Years", 75]]);
  });

  it("keeps a phase of working life where it is", () => {
    const s = plan({ retirement_age: 50, life_phases: [{ name: "Part-Time", start_age: 45 }] });
    expect(lines(retireAt(s, 55))).toEqual([["Working", 32], ["Part-Time", 45], ["Retired", 55]]);
  });
});
