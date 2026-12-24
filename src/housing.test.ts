import { describe, it, expect } from "vitest";
import { amortize, breakEvenRent, homePath, housingDerived, laterPayment, monthlyPayment, rentVsBuy } from "./housing";
import { DEFAULT_HOUSING } from "./types";

describe("monthlyPayment", () => {
  it("matches the closed-form mortgage formula", () => {
    // $300k, 6%, 30yr -> ~$1,798.65/mo
    expect(monthlyPayment(300000, 0.06, 30)).toBeCloseTo(1798.65, 1);
  });
  it("is principal / months at a zero rate", () => {
    expect(monthlyPayment(360000, 0, 30)).toBeCloseTo(1000, 6);
  });
  it("is zero for a non-positive principal or term", () => {
    expect(monthlyPayment(0, 0.06, 30)).toBe(0);
    expect(monthlyPayment(300000, 0.06, 0)).toBe(0);
  });
});

describe("amortize", () => {
  it("pays the loan off exactly at term", () => {
    const r = amortize({ price: 400000, downPct: 0.2, rate: 0.065, termYears: 30 });
    expect(r.loan).toBeCloseTo(320000, 6);
    expect(r.schedule[r.schedule.length - 1].balance).toBeCloseTo(0, 2);
    expect(r.payoffYear).toBe(30);
  });
  it("charges more total interest on a 30yr than a 15yr", () => {
    const base = { price: 400000, downPct: 0.2, rate: 0.065 };
    const y30 = amortize({ ...base, termYears: 30 });
    const y15 = amortize({ ...base, termYears: 15 });
    expect(y30.totalInterest).toBeGreaterThan(y15.totalInterest);
  });
  it("balance is monotonically non-increasing", () => {
    const r = amortize({ price: 350000, downPct: 0.2, rate: 0.06, termYears: 30 });
    for (let i = 1; i < r.schedule.length; i++) {
      expect(r.schedule[i].balance).toBeLessThanOrEqual(r.schedule[i - 1].balance + 1e-6);
    }
  });
  it("an ARM reset to a higher rate raises later interest", () => {
    const base = { price: 400000, downPct: 0.2, rate: 0.05, termYears: 30 } as const;
    const fixed = amortize({ ...base });
    const arm = amortize({ ...base, type: "arm", armFixedYears: 5, armResetRate: 0.09 });
    // post-reset, the ARM owes more (higher rate slows paydown)
    expect(arm.schedule[10].balance).toBeGreaterThan(fixed.schedule[10].balance);
  });
});

describe("rentVsBuy", () => {
  const base = {
    price: 350000, downPct: 0.2, closingPct: 0.03, rate: 0.065, termYears: 30,
    propertyTaxRate: 0.017, insuranceAnnual: 1673, maintenancePct: 0.01,
    inflation: 0.025, sellingCostsPct: 0.06, monthlyRent: 1500, years: 30,
  };

  it("returns aligned wealth arrays over the horizon", () => {
    const r = rentVsBuy({ ...base, appreciationReal: 0.0, investReturnReal: 0.05 });
    expect(r.buyWealthReal).toHaveLength(31);
    expect(r.rentWealthReal).toHaveLength(31);
  });

  it("strong appreciation + weak markets favors buying (earlier break-even)", () => {
    const buyFriendly = rentVsBuy({ ...base, appreciationReal: 0.03, investReturnReal: 0.0 });
    const rentFriendly = rentVsBuy({ ...base, appreciationReal: 0.0, investReturnReal: 0.07 });
    const be = (x: number | null) => (x === null ? Infinity : x);
    expect(be(buyFriendly.breakEvenYear)).toBeLessThan(be(rentFriendly.breakEvenYear));
  });

  it("a flat home with strong markets can leave renting ahead at the horizon", () => {
    const r = rentVsBuy({ ...base, appreciationReal: 0.0, investReturnReal: 0.07 });
    expect(r.rentWealthReal[30]).toBeGreaterThan(r.buyWealthReal[30]);
  });
});

describe("housingDerived", () => {
  const cfg = {
    enabled: true, purchase_age: 30, home_price: 350000, down_payment_pct: 0.2,
    mortgage_rate: 0.065, loan_term_years: 30, loan_type: "fixed" as const,
    arm_fixed_years: 5, arm_reset_rate: 0.075, points: 0,
    property_tax_rate: 0.017, insurance_annual: 1673, maintenance_pct: 0.01,
    pmi_rate: 0.0075, sale_age: null as number | null,
  };

  it("returns null when housing is disabled", () => {
    expect(housingDerived({ ...cfg, enabled: false }, 26, 90)).toBeNull();
  });

  it("derives the mortgage in today's dollars", () => {
    const d = housingDerived(cfg, 26, 90)!;
    expect(d.mortgage.loanToday).toBeCloseTo(280000, 6); // 80% of 350k
    expect(d.mortgage.startAge).toBe(30);
    expect(d.mortgage.payoffAge).toBe(60); // 30yr term
    expect(d.mortgage.annualPaymentToday).toBeGreaterThan(0);
  });

  it("derives carrying-cost streams (no PMI at 20% down)", () => {
    const names = housingDerived(cfg, 26, 90)!.expenses.map((e) => e.name);
    expect(names).toEqual(["Property tax", "Home insurance", "Home maintenance"]);
  });

  it("adds PMI below 20% down", () => {
    const names = housingDerived({ ...cfg, down_payment_pct: 0.1 }, 26, 90)!.expenses.map((e) => e.name);
    expect(names).toContain("PMI");
  });

  it("derives a Buy event, plus Sell when a sale is set", () => {
    expect(housingDerived(cfg, 26, 90)!.events.map((e) => e.name)).toEqual(["Buy home"]);
    const withSale = housingDerived({ ...cfg, sale_age: 55 }, 26, 90)!;
    expect(withSale.events.map((e) => e.name)).toEqual(["Buy home", "Sell home"]);
  });
});

describe("laterPayment", () => {
  const loan = { price: 400000, downPct: 0.2, rate: 0.05, termYears: 30, armFixedYears: 5, armResetRate: 0.09 };
  it("is the payment after an adjustable loan changes its rate", () => {
    const left = amortize({ ...loan, type: "arm" }).schedule[5].balance;
    expect(laterPayment({ ...loan, type: "arm" })).toBeCloseTo(monthlyPayment(left, 0.09, 25), 6);
  });
  it("is null when the rate never changes", () => {
    expect(laterPayment({ ...loan, type: "fixed" })).toBeNull();
    expect(laterPayment({ ...loan, type: "arm", armFixedYears: 30 })).toBeNull();
  });
});

describe("points", () => {
  it("cost one percent of the loan each", () => {
    const base = { price: 400000, downPct: 0.2, rate: 0.065, termYears: 30 };
    expect(amortize({ ...base, points: 1 }).upfront - amortize(base).upfront).toBeCloseTo(3200, 6);
  });
});

describe("homePath", () => {
  const life = { now: 30, horizon: 90 };
  const home = { ...DEFAULT_HOUSING, enabled: true, purchase_age: 35, home_price: 300000 };
  it("holds nothing before the purchase, then the price and the loan", () => {
    const p = homePath(home, life, 0.025);
    expect(p.worth).toHaveLength(62);
    expect(p.worth[5]).toBeNull();
    // the year it is bought is priced at the start of that year
    expect(p.worth[6]).toBeCloseTo(300000 / 1.025, 6);
    expect(p.owed[6]! / p.worth[6]!).toBeCloseTo(0.8, 9);
    expect(p.owed[36]).toBeCloseTo(0, 6);
  });
  it("starts today with a home that is owned, and ends the year before a sale", () => {
    const p = homePath({ ...home, owned: true, owned_balance: 100000, owned_payment: 12000, sale_age: 50 }, life, 0.025);
    expect([p.worth[0], p.owed[0]]).toEqual([300000, 100000]);
    expect(p.worth[20]).not.toBeNull();
    expect(p.worth[21]).toBeNull();
  });
});

describe("breakEvenRent", () => {
  const terms = {
    price: 350000, downPct: 0.2, closingPct: 0.03, rate: 0.065, termYears: 30, propertyTaxRate: 0.017,
    insuranceAnnual: 1673, maintenancePct: 0.01, inflation: 0.025, sellingCostsPct: 0.06, years: 10,
    appreciationReal: 0, investReturnReal: 0.05,
  };
  const ahead = (monthlyRent: number) => {
    const r = rentVsBuy({ ...terms, monthlyRent });
    return r.buyWealthReal[10] - r.rentWealthReal[10];
  };
  it("is where buying and renting come out even", () => {
    const even = breakEvenRent(terms)!;
    expect(ahead(even + 20)).toBeGreaterThan(0);
    expect(ahead(even - 20)).toBeLessThan(0);
  });
  it("is higher when mortgage insurance has to be paid", () => {
    expect(breakEvenRent({ ...terms, downPct: 0.1, pmiRate: 0.01 })!).toBeGreaterThan(breakEvenRent({ ...terms, downPct: 0.1 })!);
  });
});

describe("rentVsBuy after the loan", () => {
  it("stops charging the payment once the loan is paid off", () => {
    const base = {
      price: 300000, downPct: 0.2, closingPct: 0.03, rate: 0.06, propertyTaxRate: 0, insuranceAnnual: 0, maintenancePct: 0,
      appreciationReal: 0, inflation: 0, investReturnReal: 0, monthlyRent: 1000, sellingCostsPct: 0, termYears: 10,
    };
    const r = rentVsBuy({ ...base, years: 12 });
    expect(r.buyWealthReal[12] - r.buyWealthReal[11]).toBeCloseTo(12000, 6); // the rent not paid
  });
});
