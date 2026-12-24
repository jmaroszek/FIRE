import { describe, expect, it } from "vitest";
import demo from "../docs/demo-plans/demo.json";
import { coverOf, healthByYear, scaleFor, totalOf } from "./healthcare";
import { DEFAULT_PARTNER } from "./partner";
import { medicarePremiums } from "./quickPlan";
import type { Partner, Scenario } from "./types";

const plan = (patch: Partial<Scenario> = {}): Scenario => ({ ...(demo as unknown as Scenario), ...patch });
const years = (s: Scenario, health: { net_cost_real?: number[]; subsidy_real?: number[] } | null = null) => {
  const all = healthByYear(s, health);
  return (age: number) => all.find((y) => y.age === age)!;
};
const series = (value: (age: number) => number) => Array.from({ length: 59 }, (_, i) => value(32 + i));
const partner = (patch: Partial<Partner>): Partner =>
  ({ ...DEFAULT_PARTNER, enabled: true, birth_year: 1994, ...patch });

describe("your own insurance", () => {
  it("runs from the last job to Medicare", () => {
    expect(coverOf(plan())).toMatchObject({ jobsEnd: 50, from: 50, last: 64 });
    const at = years(plan());
    expect([at(49).own, at(50).own, at(64).own, at(65).own]).toEqual([0, 5000, 5000, 0]);
  });

  it("waits for a partner who still works, and lasts until the younger one is 65", () => {
    const s = plan({ partner: partner({ birth_year: 1999, retirement_age: 50, income: { ...DEFAULT_PARTNER.income, gross_salary: 50_000 } }) });
    expect(coverOf(s)).toMatchObject({ jobsEnd: 55, last: 69 });
    const at = years(s);
    // the price is for two, so one person pays half
    expect([at(54).own, at(55).own, at(64).own, at(65).own, at(69).own, at(70).own]).toEqual([0, 5000, 5000, 2500, 2500, 0]);
  });

  it("is not needed when work lasts until Medicare", () => {
    const { from, last } = coverOf(plan({ retirement_age: 67 }));
    expect(from).toBeGreaterThan(last);
  });

  it("takes the subsidy off, and never pays more than the price", () => {
    const at = years(plan(), { subsidy_real: series((age) => (age < 60 ? 2000 : 9000)) });
    expect(at(50)).toMatchObject({ own: 3000, subsidy: 2000 });
    expect(at(60)).toMatchObject({ own: 0, subsidy: 5000 });
  });
});

describe("Medicare", () => {
  it("adds the surcharge the engine found to the premiums in the plan", () => {
    const s = plan({ medical_streams: [medicarePremiums()] });
    const at = years(s, { net_cost_real: series((age) => (age < 50 ? 0 : age < 65 ? 5000 : 1100)) });
    expect(at(50)).toMatchObject({ own: 5000, surcharge: 0, medicare: 0 });
    expect(at(70).surcharge).toBe(1100);
    expect(at(70).medicare).toBe(medicarePremiums().annual + 1100);
  });
});

describe("costs you enter", () => {
  it("grow past inflation, and halve for a survivor, except long-term care", () => {
    const at = years(plan({ partner: partner({ first_death: "partner", first_death_age: 80 }) }));
    expect([at(80).care, at(81).care]).toEqual([3000, 1500]);
    expect(at(87).longTerm).toBeCloseTo(50_000 * 1.015 ** 55);
    expect(at(86).longTerm).toBe(0);
    expect(at(90).longTerm).toBe(0);
  });
});

describe("the scale", () => {
  it("lets long-term care run off the top when it would flatten the rest", () => {
    const { top, cut, ticks } = scaleFor(healthByYear(plan(), null));
    expect(cut).toBe(true);
    expect(top).toBeLessThan(20_000);
    expect(ticks).toEqual([0, 5000, 10_000]);
  });

  it("fits everything otherwise, and copes with no costs at all", () => {
    const all = healthByYear(plan({ ltc: undefined }), null);
    expect(scaleFor(all).cut).toBe(false);
    expect(scaleFor(all).top).toBeGreaterThan(Math.max(...all.map(totalOf)));
    const none = healthByYear(plan({ medical_streams: [], ltc: undefined, aca: { ...plan().aca, enabled: false } }), null);
    expect(scaleFor(none).ticks.length).toBeGreaterThan(1);
  });
});
