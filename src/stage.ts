// Where someone is on the way to and through retirement. The Overview asks a
// different question at each stage. Pure, so the rules are testable.

import { childCostsAt } from "./family";
import { fmtChance, fmtMoney } from "./format";
import type { FanSeries, Scenario, SimulateResult } from "./types";

export type Stage = "starting" | "building" | "near" | "retired";

/** Close enough to retirement that readiness matters more than saving pace. */
const NEAR_YEARS = 10;
/** Debt at or above this rate costs more than investing is likely to earn. */
export const EXPENSIVE_DEBT_RATE = 0.08;
export const EMERGENCY_MONTHS = 3;
/** Early withdrawals in fewer futures than this are not worth raising. */
const TIGHT_SHARE = 0.05;

export const startAge = (s: Scenario): number => s.sim.start_year - s.profile.birth_year;

export const isRetired = (s: Scenario): boolean => s.retirement_age <= startAge(s);

export const invested = (s: Scenario): number => s.accounts.reduce((sum, a) => sum + a.balance, 0);

export const currentLoans = (s: Scenario) =>
  s.liabilities.filter((l) => l.balance > 0 && (l.start_age == null || l.start_age <= startAge(s)));

export const owed = (s: Scenario): number => currentLoans(s).reduce((sum, l) => sum + l.balance, 0);

/** What a home already owned is worth today, and the mortgage left on it. */
export function ownedHome(s: Scenario): { value: number; mortgage: number } | null {
  const h = s.housing;
  return h?.enabled && h.owned ? { value: h.home_price, mortgage: h.owned_balance ?? 0 } : null;
}

/** What you own less what you owe, with the value of a home already owned. */
export function netWorth(s: Scenario): { total: number; equity: number | null } {
  const home = ownedHome(s);
  const equity = home ? home.value - home.mortgage : null;
  return { total: invested(s) + (equity ?? 0) - owed(s), equity };
}

/** Net worth over time in today's dollars. A mortgage counts against it, so the home does too. */
export const worthFan = (result: SimulateResult): FanSeries =>
  result.net_worth_incl_home?.p50?.length ? result.net_worth_incl_home : result.fan.real;

/** What the accounts hold `year` years from now in a typical future, leaving out the
 *  home and loans, which cannot pay for retirement. */
export function savedAt(result: SimulateResult, year: number): number {
  const pools = Object.values(result.pool_medians_real ?? {});
  return pools.length ? pools.reduce((sum, p) => sum + (p[year] ?? 0), 0) : result.fan.real.p50[year];
}

/** What the accounts must supply in the first year of retirement (or this year, if retired),
 *  after pay and benefits, and that as a share of what they hold. */
export function firstYearDraw(s: Scenario, result: SimulateResult): { amount: number; saved: number; rate: number | null } {
  const at = Math.max(s.retirement_age - startAge(s), 0);
  const saved = savedAt(result, at);
  const amount = Math.max(0, (result.expenses_median_real[at] ?? 0) + (result.taxes_median_real[at] ?? 0)
    - (result.ss_income_median_real[at] ?? 0) - (result.wages_median_real[at] ?? 0));
  return { amount, saved, rate: saved > 0 ? amount / saved : null };
}

/** Living, medical and children's costs in the first year of the plan, without loans or tax. */
export function currentSpending(s: Scenario): number {
  const age = startAge(s);
  return [...s.expense_streams, ...s.medical_streams]
    .filter((e) => (e.start_age ?? age) <= age && (e.end_age ?? Infinity) >= age)
    .reduce((sum, e) => sum + e.annual, childCostsAt(s, age));
}

export function stageOf(s: Scenario): Stage {
  if (isRetired(s)) return "retired";
  if (s.retirement_age - startAge(s) <= NEAR_YEARS) return "near";
  return invested(s) - owed(s) < currentSpending(s) ? "starting" : "building";
}

/** When spending outruns pay while still working: the age most futures run dry, and
 *  how much that year is short. Every later answer depends on fixing this first. */
export function shortBeforeRetiring(s: Scenario, result: SimulateResult): { age: number; gap: number } | null {
  const working = s.retirement_age - startAge(s);
  const i = result.survival_curve.slice(0, Math.max(working, 0)).findIndex((alive) => alive < 0.5);
  if (i < 0) return null;
  // The run reports what was paid for, which is less than planned once money is gone.
  const loans = currentLoans(s).reduce((sum, l) => sum + l.annual_payment, 0);
  const planned = i === 0 ? currentSpending(s) + loans : 0;
  const gap = Math.max(result.expenses_median_real[i] ?? 0, planned) + (result.taxes_median_real[i] ?? 0)
    - (result.wages_median_real[i] ?? 0);
  return gap > 0 ? { age: startAge(s) + i, gap } : null;
}

export interface Foundation {
  id: "emergency" | "tight" | "match" | "debt";
  title: string;
  ok: boolean;
  detail: string;
}

const oneDecimal = (v: number) => String(Math.round(v * 10) / 10);

/** The basics that come before a retirement date. Only those that apply. */
export function foundations(s: Scenario, result: SimulateResult | null = null): Foundation[] {
  const out: Foundation[] = [];
  const monthly = currentSpending(s) / 12;
  if (monthly > 0) {
    const cash = s.accounts.filter((a) => a.type === "cash").reduce((sum, a) => sum + a.balance, 0);
    const months = cash / monthly;
    const ok = months >= EMERGENCY_MONTHS;
    out.push({
      id: "emergency", title: "Emergency fund", ok,
      detail: `Your cash covers ${oneDecimal(months)} months of spending. ${
        ok ? "Three to six is a common goal." : "Aim for three to six before you invest more."}`,
    });
  }
  const tight = result?.working_squeeze;
  if (tight && tight.share >= TIGHT_SHARE) {
    const when = tight.first_age === tight.last_age ? `at ${tight.first_age}`
      : `between ${tight.first_age} and ${tight.last_age}`;
    out.push({
      id: "tight", title: "Tight years ahead", ok: false,
      detail: `In ${fmtChance(tight.share)} of futures you take money out of a retirement account early ${when}, `
        + `with about ${fmtMoney(tight.median_penalty_real)} in penalties. More cash now would prevent it.`,
    });
  }
  const spouse = s.partner?.enabled ? s.partner.income : null;
  const full = s.income.gross_salary * s.income.employer_match_pct
    + (spouse ? spouse.gross_salary * spouse.employer_match_pct : 0);
  const matched = result?.investing_real?.match?.[0];
  if (full > 0 && matched !== undefined) {
    const ok = matched >= full * 0.95;
    out.push({
      id: "match", title: "Employer match", ok,
      detail: ok ? `You get the full match, about ${fmtMoney(full)} this year.`
        : `You get about ${fmtMoney(matched)} of a possible ${fmtMoney(full)} this year. The match is part of your pay, so put free money there first.`,
    });
  }
  const loans = currentLoans(s);
  if (loans.length) {
    const worst = loans.reduce((a, b) => (b.interest_rate > a.interest_rate ? b : a));
    const ok = worst.interest_rate < EXPENSIVE_DEBT_RATE;
    out.push({
      id: "debt", title: "Expensive debt", ok,
      detail: ok
        ? `None of your loans charge ${EXPENSIVE_DEBT_RATE * 100}% or more, so you can invest while you pay them.`
        : `${worst.name} costs ${oneDecimal(worst.interest_rate * 100)}% a year, more than investments are likely to earn. Pay it off first, after the match.`,
    });
  }
  return out;
}
