// Turns the few answers of the guided setup into a whole plan. Everything not
// asked keeps a sensible default that can be changed later. Pure and testable.

import { DEFAULT_HOUSING, type Account, type AccountType, type Scenario } from "./types";

export interface LoanAnswer { name: string; balance: number; rate: number; payment: number }

export interface Answers {
  age: number;
  retired: boolean;
  retireAge: number;
  /** Yearly pay before tax, today. */
  salary: number;
  /** Employer match, as a share of pay. */
  match: number;
  /** Yearly spending without taxes and loan payments. */
  needs: number;
  wants: number;
  /** Full yearly price of health insurance bought on your own, before Medicare. */
  healthPremium: number;
  balances: Record<"cash" | "taxable" | "trad_401k" | "roth_ira" | "hsa", number>;
  stocks: number;
  loans: LoanAnswer[];
  ownsHome: boolean;
  /** What the home is worth, what is owed on it, and the yearly principal and interest. */
  home: { value: number; mortgage: number; rate: number; payment: number };
  /** Already receiving Social Security. */
  claimed: boolean;
  /** Monthly benefit: today's if claimed, otherwise the statement's figure at 67. 0 = unknown. */
  benefit: number;
  stateTax: number;
}

export const FULL_BENEFIT_AGE = 67;
const EARLIEST_CLAIM = 62;
export const MEDICARE_AGE = 65;
/** A year of standard Medicare premiums in 2027: Part B at $209.40 a month (CMS) and an
 *  average stand-alone Part D plan at about $36. Surcharges on high incomes are separate. */
export const MEDICARE_PREMIUMS = Math.round((209.4 + 36) * 12);
/** A name in the medical list that already covers those premiums. */
export const COVERS_MEDICARE = /medicare|medigap|part b/i;
export const medicarePremiums = () => ({
  name: "Medicare Premiums", annual: MEDICARE_PREMIUMS, start_age: MEDICARE_AGE, end_age: null,
  inflates: true, extra_inflation: 0, is_medical: false, essential: true,
});
const TYPICAL_EXPENSE_RATIO = 0.001;
/** Share of a brokerage or Roth balance taken to be money put in, not growth. */
const CONTRIBUTED_SHARE = 0.7;
/** Pay in earlier years, against today's, for the Social Security estimate. */
const PAST_PAY_SHARE = 0.75;

export const defaultAnswers = (): Answers => ({
  age: 35, retired: false, retireAge: 60,
  salary: 70_000, match: 0.04,
  needs: 36_000, wants: 9_000, healthPremium: 9_500,
  balances: { cash: 0, taxable: 0, trad_401k: 0, roth_ira: 0, hsa: 0 },
  stocks: 0.8, loans: [],
  ownsHome: false, home: { value: 0, mortgage: 0, rate: 0.05, payment: 0 },
  claimed: false, benefit: 0, stateTax: 0.05,
});

/** Share of the full benefit paid when claiming at this age (SSA early reduction, and
 *  8% more for each year of waiting until 70). */
export function claimingShare(age: number): number {
  if (age > FULL_BENEFIT_AGE) return 1 + 0.08 * (Math.min(age, 70) - FULL_BENEFIT_AGE);
  const early = Math.max(0, FULL_BENEFIT_AGE - Math.max(age, EARLIEST_CLAIM)) * 12;
  return 1 - Math.min(early, 36) * (5 / 900) - Math.max(early - 36, 0) * (5 / 1200);
}

export function problemWith(a: Answers): string | null {
  if (!Number.isInteger(a.age) || (!a.retired && !Number.isInteger(a.retireAge))) return "Enter ages in whole years.";
  if (!(a.age >= 16 && a.age <= 100)) return "Enter an age between 16 and 100.";
  if (!a.retired && a.retireAge <= a.age) return "Retirement needs to be after your current age.";
  if (!a.retired && a.retireAge > 80) return "Enter a retirement age of 80 or less.";
  if (a.needs + a.wants <= 0) return "Enter what you spend in a year.";
  if (a.match > 0.25) return "Enter the employer match as a share of your pay, 25% or less.";
  if (a.stateTax > 0.15) return "Enter a state income tax rate of 15% or less.";
  const { value, mortgage, rate, payment } = a.home;
  if (a.ownsHome && value <= 0) return "Enter what your home is worth.";
  if (a.ownsHome && mortgage > 0 && payment <= mortgage * rate) {
    return "The mortgage payment does not cover its interest, so it would never be paid off.";
  }
  const stuck = a.loans.find((l) => l.balance > 0 && l.payment <= l.balance * l.rate);
  if (stuck) return `The payment on ${stuck.name || "a loan"} does not cover its interest, so it would never be paid off.`;
  return null;
}

export function buildPlan(blank: Scenario, a: Answers): Scenario {
  const birthYear = blank.sim.start_year - a.age;
  const b = a.balances;
  const accounts: Account[] = (Object.keys(b) as AccountType[])
    .map((type) => ({ type, balance: b[type as keyof typeof b] }))
    .filter((account) => account.balance > 0)
    .map((account) => ({
      ...account,
      ...(account.type === "taxable" ? { cost_basis: Math.round(account.balance * CONTRIBUTED_SHARE) } : {}),
      ...(account.type === "roth_ira"
        ? { roth_contribution_basis: Math.round(account.balance * CONTRIBUTED_SHARE) } : {}),
    }));
  const spending = [
    { id: "needs", name: "Needs", annual: a.needs, essential: true },
    { id: "wants", name: "Wants", annual: a.wants, essential: false },
  ].filter((e) => e.annual > 0).map((e) => ({
    ...e, start_age: null, end_age: null, inflates: true, extra_inflation: 0, is_medical: false,
  }));
  const claimAge = a.claimed && a.age < FULL_BENEFIT_AGE ? Math.max(a.age, EARLIEST_CLAIM) : FULL_BENEFIT_AGE;

  return {
    ...blank,
    profile: { ...blank.profile, birth_year: birthYear, state_tax_rate: a.stateTax,
      horizon_age: Math.max(blank.profile.horizon_age, Math.min(a.age + 20, 105)) },
    retirement_age: a.retired ? a.age : a.retireAge,
    accounts,
    allocation: { stocks: a.stocks, bonds: Math.round((1 - a.stocks) * 10_000) / 10_000, cash: 0 },
    market: { ...blank.market, expense_ratio: TYPICAL_EXPENSE_RATIO },
    income: { ...blank.income, gross_salary: a.retired ? 0 : a.salary, real_growth: 0.03,
      employer_match_pct: a.retired ? 0 : a.match },
    expense_streams: spending,
    medical_streams: [medicarePremiums()],
    // Property tax, insurance and repairs are in the spending answer, so the home adds none.
    ...(a.ownsHome ? { housing: {
      ...DEFAULT_HOUSING, enabled: true, owned: true, purchase_age: a.age, home_price: a.home.value,
      owned_balance: a.home.mortgage, owned_payment: a.home.mortgage > 0 ? a.home.payment : 0,
      mortgage_rate: a.home.rate, property_tax_rate: 0, insurance_annual: 0, maintenance_pct: 0,
    } } : {}),
    liabilities: a.loans.filter((l) => l.balance > 0).map((l) => ({
      name: l.name.trim() || "Loan", balance: l.balance, interest_rate: l.rate, annual_payment: l.payment,
    })),
    // Most plans cannot fund an HSA, so it joins the savings order only if one exists.
    waterfall: b.hsa > 0 ? blank.waterfall : blank.waterfall.filter((step) => step.account !== "hsa"),
    // Moving money to Roth in low-tax years is what makes stopping early affordable.
    conversion_rule: a.retired ? blank.conversion_rule
      : { ...blank.conversion_rule, kind: "fill_bracket", bracket_top: "12", protect_aca_subsidy: true },
    aca: { ...blank.aca, enabled: a.healthPremium > 0 && a.age < 65,
      benchmark_annual: a.healthPremium, actual_annual: a.healthPremium },
    social_security: {
      ...blank.social_security,
      claiming_age: claimAge,
      ...(a.benefit > 0 || a.retired
        ? { benefit_mode: "manual" as const,
            monthly_at_fra: Math.round(a.benefit / (a.claimed ? claimingShare(claimAge) : 1)) }
        : { benefit_mode: "estimated" as const, work_start_age: Math.min(22, a.age),
            prior_avg_earnings: Math.round(a.salary * PAST_PAY_SHARE) }),
    },
    sim: { ...blank.sim, coast_target_age: Math.max(blank.sim.coast_target_age, a.age + 1) },
  };
}
