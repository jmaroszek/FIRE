// Turns the few answers of the guided setup into a whole plan. Everything not
// asked keeps a sensible default that can be changed later. Pure and testable.

import type { Account, AccountType, Scenario } from "./types";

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
  /** Already receiving Social Security. */
  claimed: boolean;
  /** Monthly benefit: today's if claimed, otherwise the statement's figure at 67. 0 = unknown. */
  benefit: number;
  stateTax: number;
}

export const FULL_BENEFIT_AGE = 67;
const EARLIEST_CLAIM = 62;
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
  stocks: 0.8, loans: [], claimed: false, benefit: 0, stateTax: 0.05,
});

/** Share of the full benefit paid when claiming at this age (SSA early reduction). */
export function claimingShare(age: number): number {
  const early = Math.max(0, FULL_BENEFIT_AGE - Math.max(age, EARLIEST_CLAIM)) * 12;
  return 1 - Math.min(early, 36) * (5 / 900) - Math.max(early - 36, 0) * (5 / 1200);
}

export function problemWith(a: Answers): string | null {
  if (!(a.age >= 16 && a.age <= 100)) return "Enter an age between 16 and 100.";
  if (!a.retired && a.retireAge <= a.age) return "Retirement needs to be after your current age.";
  if (!a.retired && a.retireAge > 80) return "Enter a retirement age of 80 or less.";
  if (a.needs + a.wants <= 0) return "Enter what you spend in a year.";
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
