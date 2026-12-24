// A spouse in the plan: the defaults, and the few facts the app reads off one.

import { MEDICARE_AGE } from "./constants";
import type { Partner, Scenario } from "./types";

export const DEFAULT_PARTNER: Partner = {
  enabled: false, birth_year: 2000,
  income: { gross_salary: 0, real_growth: 0.03, growth_mode: "nominal", employer_match_pct: 0, bonus: 0 },
  retirement_age: null,
  social_security: { benefit_mode: "estimated", monthly_at_fra: 0, claiming_age: 67, haircut: 1,
    work_start_age: 22, prior_avg_earnings: 0, recorded_earnings: {} },
  first_death: "none", first_death_age: 85, survivor_spending: 0.8, life_table: "average",
};

/** Plan with a spouse, or without. Their details are kept for the next time. A new one starts
 *  at your own age, not from a stranger's birth year. */
export function withPartner(s: Scenario, enabled: boolean): Scenario {
  const p = s.partner ?? DEFAULT_PARTNER;
  const isNew = enabled && p.birth_year === DEFAULT_PARTNER.birth_year;
  return { ...s, partner: { ...p, enabled, ...(isNew ? { birth_year: s.profile.birth_year } : {}) } };
}

export interface PartnerDates {
  /** Add this to a partner's age to get yours in the same year. */
  offset: number;
  /** The rest are your age in the year each thing happens. */
  retires: number;
  claims: number;
  medicare: number;
  /** The first year only one of you is alive, or null. */
  survivorFrom: number | null;
}

export function partnerDates(s: Scenario): PartnerDates | null {
  const p = s.partner;
  if (!p?.enabled) return null;
  const offset = p.birth_year - s.profile.birth_year;
  return {
    offset,
    retires: p.retirement_age != null ? p.retirement_age + offset : s.retirement_age,
    claims: p.social_security.claiming_age + offset,
    medicare: MEDICARE_AGE + offset,
    survivorFrom: p.first_death === "none" ? null
      : p.first_death_age + 1 + (p.first_death === "partner" ? offset : 0),
  };
}

/** Whether your partner still earns a paycheck after you retire. */
export function partnerWorksLonger(s: Scenario): boolean {
  const dates = partnerDates(s);
  return dates != null && s.partner!.income.gross_salary > 0 && dates.retires > s.retirement_age;
}

export const partnerAge = (s: Scenario): number => s.sim.start_year - (s.partner?.birth_year ?? s.sim.start_year);
