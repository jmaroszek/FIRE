import { describe, expect, it } from "vitest";
import { buildPlan, claimingShare, defaultAnswers, problemWith, setPartnered, type Answers } from "./quickPlan";
import type { Scenario } from "./types";

const blank = {
  profile: { birth_year: 2000, horizon_age: 90 }, sim: { start_year: 2027, coast_target_age: 60 },
  market: {}, income: {}, aca: {}, social_security: {}, conversion_rule: { kind: "none" },
  waterfall: [{ account: "trad_401k", kind: "to_match" }, { account: "hsa", kind: "max" }],
} as unknown as Scenario;
const build = (patch: Partial<Answers>) => buildPlan(blank, { ...defaultAnswers(), ...patch });

describe("buildPlan", () => {
  it("carries the answers over and leaves out empty accounts", () => {
    const s = build({ age: 30, balances: { cash: 5000, taxable: 0, trad_401k: 0, roth_ira: 10_000, hsa: 0 } });
    expect(s.profile.birth_year).toBe(1997);
    expect(s.accounts.map((a) => [a.type, a.balance])).toEqual([["cash", 5000], ["roth_ira", 10_000]]);
    expect(s.accounts[1].roth_contribution_basis).toBe(7000);
    expect(s.waterfall.map((w) => w.account)).toEqual(["trad_401k"]);
    expect(s.social_security.benefit_mode).toBe("estimated");
  });

  it("gives a partner their part of the retirement accounts", () => {
    const { partner } = defaultAnswers();
    const s = build({ hasPartner: true, balances: { cash: 0, taxable: 0, trad_401k: 90_000, roth_ira: 20_000, hsa: 0 },
      partner: { ...partner, trad: 30_000, roth: 50_000 } });
    expect(s.accounts.map((a) => [a.type, a.balance, a.owner])).toEqual([
      ["trad_401k", 60_000, undefined], ["trad_401k", 30_000, "partner"], ["roth_ira", 20_000, "partner"]]);
    expect(s.accounts[2].roth_contribution_basis).toBe(14_000);
  });

  it("makes someone retired today, with no pay and no estimate", () => {
    const s = build({ age: 70, retired: true, claimed: true, benefit: 2400 });
    expect([s.retirement_age, s.income.gross_salary, s.income.employer_match_pct]).toEqual([70, 0, 0]);
    expect(s.social_security).toMatchObject({ benefit_mode: "manual", monthly_at_fra: 2400, claiming_age: 67 });
    expect([s.aca.enabled, s.conversion_rule.kind]).toEqual([false, "none"]);
  });

  it("undoes the early-claiming cut on a benefit already being paid", () => {
    const s = build({ age: 63, retired: true, claimed: true, benefit: 1500 });
    expect(s.social_security.claiming_age).toBe(63);
    expect(s.social_security.monthly_at_fra * claimingShare(63)).toBeCloseTo(1500, 0);
    expect(claimingShare(62)).toBeCloseTo(0.7);
    expect(claimingShare(67)).toBe(1);
    expect(claimingShare(70)).toBeCloseTo(1.24);
  });

  it("adds Medicare premiums from 65, and a home already owned without its costs twice", () => {
    expect(build({}).medical_streams).toMatchObject([{ annual: 2945, start_age: 65 }]);
    expect(build({}).housing).toBeUndefined();
    const s = build({ age: 45, ownsHome: true, home: { value: 400_000, mortgage: 250_000, rate: 0.04, payment: 18_000 } });
    expect(s.housing).toMatchObject({ enabled: true, owned: true, home_price: 400_000, owned_balance: 250_000,
      owned_payment: 18_000, mortgage_rate: 0.04, property_tax_rate: 0, insurance_annual: 0, maintenance_pct: 0 });
  });

  it("plans well past today for someone old", () => {
    expect(build({ age: 88, retired: true }).profile.horizon_age).toBe(105);
  });
});

describe("problemWith", () => {
  const problem = (patch: Partial<Answers>) => problemWith({ ...defaultAnswers(), ...patch });
  it("catches answers that make no plan", () => {
    expect(problem({})).toBeNull();
    expect(problem({ age: 5 })).toMatch(/16/);
    expect(problem({ age: 60, retireAge: 60 })).toMatch(/after your current age/);
    expect(problem({ age: 60, retireAge: 50, retired: true })).toBeNull();
    expect(problem({ age: 30.7 })).toMatch(/whole years/);
    expect(problem({ match: 3 })).toMatch(/25%/);
    expect(problem({ stateTax: 0.95 })).toMatch(/15%/);
    const home = { value: 400_000, mortgage: 250_000, rate: 0.06, payment: 9000 };
    expect(problem({ ownsHome: true, home })).toMatch(/mortgage/);
    expect(problem({ ownsHome: false, home })).toBeNull();
    expect(problem({ needs: 0, wants: 0 })).toMatch(/spend/);
    expect(problem({ loans: [{ name: "Card", balance: 6000, rate: 0.2, payment: 1000 }] })).toMatch(/Card/);
  });
});

describe("a plan for two", () => {
  const two = (patch: Partial<Answers> = {}, partner: Partial<Answers["partner"]> = {}) =>
    build({ age: 40, hasPartner: true, ...patch, partner: { ...defaultAnswers().partner, age: 36, ...partner } });

  it("gives each person their own pay, dates and Medicare", () => {
    const s = two({}, { salary: 60_000, retireAge: 58 });
    expect(s.partner).toMatchObject({ enabled: true, birth_year: 1991, retirement_age: 58 });
    expect(s.partner!.income.gross_salary).toBe(60_000);
    // your age when each of you reaches 65
    expect(s.medical_streams.map((m) => m.start_age)).toEqual([65, 69]);
  });

  it("runs until the younger one reaches the usual end, and plans for a survivor", () => {
    const s = two();
    expect(s.profile.horizon_age).toBe(94);
    expect(s.partner).toMatchObject({ first_death: "you", first_death_age: 85 });
    expect(two({}, { age: 50 }).partner!.first_death).toBe("partner");
  });

  it("leaves a partner without a record at zero, not estimated", () => {
    const s = two({}, { works: false });
    expect(s.partner!.income.gross_salary).toBe(0);
    expect(s.partner!.social_security).toMatchObject({ benefit_mode: "manual", monthly_at_fra: 0 });
  });

  it("doubles first guesses but keeps what was typed", () => {
    const a = setPartnered({ ...defaultAnswers(), age: 50, needs: 40_000 }, true);
    expect([a.needs, a.healthPremium, a.partner.age]).toEqual([40_000, 19_000, 50]);
    expect(setPartnered(a, false).healthPremium).toBe(9_500);
  });

  it("rejects a partner's impossible dates", () => {
    const a = { ...defaultAnswers(), hasPartner: true };
    expect(problemWith({ ...a, partner: { ...a.partner, age: 62 } })).toMatch(/partner's retirement/);
    expect(problemWith(a)).toBeNull();
  });
});
