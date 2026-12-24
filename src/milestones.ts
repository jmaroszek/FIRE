// The turning points of a plan, in the order they happen. Pure and testable.

import { MEDICARE_AGE, PENALTY_FREE_AGE } from "./constants";
import { childAges } from "./family";
import { fmtMoney, fmtShort } from "./format";
import { yearsToRepay } from "./housing";
import { partnerDates } from "./partner";
import { currentLoans, savedAt, startAge, worthFan } from "./stage";
import type { Scenario, SimulateResult } from "./types";

export interface Milestone {
  age: number;
  label: string;
  detail?: string;
  /** Retirement itself, drawn stronger than the rest. */
  major?: boolean;
}

const NET_WORTH_MARKS = [
  0, 50_000, 100_000, 250_000, 500_000, 1_000_000, 2_000_000, 3_000_000, 5_000_000, 10_000_000,
];
/** How many net worth marks to show: the next two, not the whole ladder. */
const MARKS_SHOWN = 2;

const roundTo = (v: number, unit: number) => fmtMoney(Math.round(v / unit) * unit);

export function milestones(s: Scenario, result: SimulateResult): Milestone[] {
  const now = startAge(s);
  const end = s.profile.horizon_age;
  const out: Milestone[] = [];
  const add = (age: number, label: string, detail?: string, major = false) => {
    if (age > now && age <= end) out.push({ age, label, detail, major });
  };

  const monthlyBenefit = (age: number) => {
    const paid = result.ss_income_median_real[age - now];
    if (!(paid > 0)) return undefined;
    return `About ${roundTo(paid / 12, 100)} a month${s.partner?.enabled ? " for your household" : " in today's dollars"}`;
  };

  const loans = currentLoans(s);
  const clear = Math.max(0, ...loans.map((l) => yearsToRepay(l.balance, l.interest_rate, l.annual_payment)));
  if (loans.length && isFinite(clear)) {
    add(now + clear, "Loans paid off", loans.map((l) => l.name).join(", "));
  }

  // Year-end net worth: index 0 is today, index i is i years from now.
  const median = worthFan(result).p50;
  if (s.retirement_age > now) {
    NET_WORTH_MARKS.filter((mark) => mark > median[0])
      .map((mark) => ({ mark, years: median.findIndex((v) => v >= mark) }))
      .filter(({ years }) => years > 0 && now + years <= s.retirement_age)
      .slice(0, MARKS_SHOWN)
      .forEach(({ mark, years }) => add(now + years, 
        mark === 0 ? "Own more than you owe" : `Net worth ${fmtShort(mark)}`, "In a typical future"));
    const atRetirement = savedAt(result, s.retirement_age - now);
    add(s.retirement_age, "Retire", atRetirement > 0
      ? `With about ${roundTo(atRetirement, 10_000)} saved in a typical future` : undefined, true);
  }

  const home = s.housing;
  if (home?.enabled) {
    if (home.owned) {
      const years = yearsToRepay(home.owned_balance ?? 0, home.mortgage_rate, home.owned_payment ?? 0);
      if (isFinite(years) && (home.sale_age ?? Infinity) > now + years) add(now + years, "Mortgage paid off");
    } else {
      add(home.purchase_age, "Buy a home", `${fmtMoney(home.home_price)} in today's dollars`);
    }
    if (home.sale_age != null) add(home.sale_age, "Sell the home");
  }
  for (const c of s.children ?? []) {
    const { home: atHome, college } = childAges(s, c);
    add(atHome[0], `${c.name} is born`);
    if (college) add(college[0], `${c.name} starts college`, `${fmtMoney(c.college_annual)} a year in today's dollars`);
  }
  for (const m of s.relocations ?? []) {
    const change = Math.round(m.spending_change * 100);
    add(m.start_age, m.name, change ? `Living costs ${Math.abs(change)}% ${change < 0 ? "lower" : "higher"}` : undefined);
  }
  if (s.retirement_age < PENALTY_FREE_AGE) {
    add(Math.ceil(PENALTY_FREE_AGE), "Retirement accounts open", "No early-withdrawal penalty after 59½");
  }
  const partner = partnerDates(s);
  add(MEDICARE_AGE, partner ? "Your Medicare starts" : "Medicare starts");
  const ss = s.social_security;
  if (ss.monthly_at_fra > 0 || ss.benefit_mode === "estimated") {
    add(ss.claiming_age, partner ? "Claim your Social Security" : "Claim Social Security", monthlyBenefit(ss.claiming_age));
  }
  if (partner) {
    const p = s.partner!;
    if (p.income.gross_salary > 0 && partner.retires !== s.retirement_age) add(partner.retires, "Your partner retires");
    if (partner.medicare !== MEDICARE_AGE) add(partner.medicare, "Partner's Medicare starts");
    if (result.ss_income_median_real[partner.claims - now] > 0) {
      add(partner.claims, "Partner claims Social Security", monthlyBenefit(partner.claims));
    }
    if (partner.survivorFrom != null) {
      add(partner.survivorFrom, p.first_death === "you" ? "Your partner lives on alone" : "You live on alone",
        ["Single tax rates", monthlyBenefit(partner.survivorFrom)].filter(Boolean).join(". "));
    }
  }
  const rmd = result.rmd_schedule[0];
  if (rmd) add(rmd.age, "Required withdrawals begin", "Yearly minimums from traditional accounts");

  return out.sort((a, b) => a.age - b.age);
}
