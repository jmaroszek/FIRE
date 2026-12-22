// Where someone is on the way to and through retirement. The Overview asks a
// different question at each stage. Pure, so the rules are testable.

import type { Scenario, SimulateResult } from "./types";

export type Stage = "starting" | "building" | "near" | "retired";

/** Close enough to retirement that readiness matters more than saving pace. */
const NEAR_YEARS = 10;
/** Debt at or above this rate costs more than investing is likely to earn. */
export const EXPENSIVE_DEBT_RATE = 0.08;
export const EMERGENCY_MONTHS = 3;

export const startAge = (s: Scenario): number => s.sim.start_year - s.profile.birth_year;

export const isRetired = (s: Scenario): boolean => s.retirement_age <= startAge(s);

export const invested = (s: Scenario): number => s.accounts.reduce((sum, a) => sum + a.balance, 0);

export const currentLoans = (s: Scenario) =>
  s.liabilities.filter((l) => l.balance > 0 && (l.start_age == null || l.start_age <= startAge(s)));

export const owed = (s: Scenario): number => currentLoans(s).reduce((sum, l) => sum + l.balance, 0);

/** Living and medical spending in the first year of the plan, without loans or tax. */
export function currentSpending(s: Scenario): number {
  const age = startAge(s);
  return [...s.expense_streams, ...s.medical_streams]
    .filter((e) => (e.start_age ?? age) <= age && (e.end_age ?? Infinity) >= age)
    .reduce((sum, e) => sum + e.annual, 0);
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
  const gap = (result.expenses_median_real[i] ?? 0) + (result.taxes_median_real[i] ?? 0)
    - (result.wages_median_real[i] ?? 0);
  return gap > 0 ? { age: startAge(s) + i, gap } : null;
}

export interface Foundation {
  id: "emergency" | "match" | "debt";
  title: string;
  ok: boolean;
  detail: string;
}

const oneDecimal = (v: number) => String(Math.round(v * 10) / 10);

/** The basics that come before a retirement date. Only those that apply. */
export function foundations(s: Scenario): Foundation[] {
  const out: Foundation[] = [];
  const monthly = currentSpending(s) / 12;
  if (monthly > 0) {
    const cash = s.accounts.filter((a) => a.type === "cash").reduce((sum, a) => sum + a.balance, 0);
    const months = cash / monthly;
    const ok = months >= EMERGENCY_MONTHS;
    out.push({
      id: "emergency", title: "Emergency Fund", ok,
      detail: `Your cash covers ${oneDecimal(months)} months of spending. ${
        ok ? "Three to six is a common goal." : "Aim for three to six before you invest more."}`,
    });
  }
  if (s.income.employer_match_pct > 0) {
    const first = s.waterfall[0];
    const ok = first != null && first.kind !== "fixed"
      && (first.account === "trad_401k" || first.account === "roth_401k");
    out.push({
      id: "match", title: "Employer Match", ok,
      detail: ok ? "You save enough to get the full match before anything else."
        : "Your savings order does not start with the full match. The match is part of your pay.",
    });
  }
  const loans = currentLoans(s);
  if (loans.length) {
    const worst = loans.reduce((a, b) => (b.interest_rate > a.interest_rate ? b : a));
    const ok = worst.interest_rate < EXPENSIVE_DEBT_RATE;
    out.push({
      id: "debt", title: "Expensive Debt", ok,
      detail: ok
        ? `None of your loans charge ${EXPENSIVE_DEBT_RATE * 100}% or more, so you can invest while you pay them.`
        : `${worst.name} costs ${oneDecimal(worst.interest_rate * 100)}% a year, more than investments are likely to earn. Pay it off first, after the match.`,
    });
  }
  return out;
}
