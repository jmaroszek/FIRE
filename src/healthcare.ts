// What healthcare costs in each year of the plan, by kind. The costs you enter are worked out
// here, so they follow a drag. The subsidy and the surcharge depend on income, so they come
// from the engine's typical future.

import { MEDICARE_AGE } from "./constants";
import { partnerDates } from "./partner";
import { COVERS_MEDICARE } from "./quickPlan";
import { activeIn, lifeOf } from "./timeline";
import type { ExpenseStream, LTCConfig, Scenario, SimulateResult } from "./types";

export type HealthKind = "care" | "medicare" | "own" | "longTerm";

export interface HealthYear extends Record<HealthKind, number> {
  age: number;
  /** Help with your own insurance, already taken off `own`. */
  subsidy: number;
  /** The part of `medicare` charged for a high income. */
  surcharge: number;
}

export const DEFAULT_CARE: LTCConfig = { enabled: false, onset_age: 84, annual_cost: 0, duration_years: 3, extra_inflation: 0.015 };

export const isMedicare = (stream: ExpenseStream) => COVERS_MEDICARE.test(stream.name);

/** How much a cost has grown past inflation by `age`. */
export const growthBy = (s: Scenario, extra: number, age: number) => (1 + extra) ** (age - lifeOf(s).now);

export interface Cover {
  /** The first year without a job's insurance. */
  jobsEnd: number;
  /** The first and last year you buy your own. `last` is before `from` when there is none to buy. */
  from: number;
  last: number;
  /** Years added when a younger partner needs it for longer than you do. */
  longer: number;
}

/** The ages, yours, between insurance from a job and Medicare for the youngest of you. */
export function coverOf(s: Scenario): Cover {
  const { now } = lifeOf(s);
  const partner = partnerDates(s);
  const longer = Math.max(partner?.offset ?? 0, 0);
  const last = s.aca.coverage_end_age - 1 + longer;
  // cover from a job lasts until the last of you stops working
  const theyStop = partner && s.partner!.income.gross_salary > 0 ? partner.retires : null;
  const youStop = theyStop != null && s.income.gross_salary <= 0 ? now : s.retirement_age;
  const jobsEnd = Math.max(youStop, theyStop ?? 0, now);
  return { jobsEnd, from: Math.max(s.aca.coverage_start_age, jobsEnd), last, longer };
}

/** The ages of whoever is alive when you are, or would be, `age`. */
function agesAlive(s: Scenario, age: number): number[] {
  const partner = partnerDates(s);
  if (!partner) return [age];
  const alone = partner.survivorFrom != null && age >= partner.survivorFrom;
  const died = alone ? s.partner!.first_death : null;
  return [...(died === "you" ? [] : [age]), ...(died === "partner" ? [] : [age - partner.offset])];
}

export function healthByYear(s: Scenario, found: SimulateResult["healthcare"] | null): HealthYear[] {
  const { now, horizon } = lifeOf(s);
  const cover = coverOf(s);
  const years: HealthYear[] = [];
  for (let age = now; age <= horizon; age++) {
    const t = age - now;
    const alive = agesAlive(s, age);
    const share = s.partner?.enabled && alive.length === 1 ? 0.5 : 1;
    let care = 0, medicare = 0;
    for (const stream of s.medical_streams ?? []) {
      if (!activeIn(stream, age)) continue;
      const cost = stream.annual * growthBy(s, stream.extra_inflation, age) * share
        * (stream.inflates ? 1 : (1 + s.inflation.mean) ** -t);
      if (isMedicare(stream)) medicare += cost; else care += cost;
    }
    const insured = s.aca.enabled && age >= cover.from ? alive.filter((a) => a < s.aca.coverage_end_age).length : 0;
    const price = s.aca.actual_annual * (s.partner?.enabled ? insured / 2 : insured);
    const subsidy = Math.min(found?.subsidy_real?.[t] ?? 0, price);
    const own = price - subsidy;
    // the engine gives your own insurance and the surcharge as one number
    const surcharge = s.irmaa.enabled && alive.some((a) => a >= MEDICARE_AGE)
      ? Math.max((found?.net_cost_real?.[t] ?? 0) - own, 0) : 0;
    const ltc = s.ltc;
    const longTerm = ltc?.enabled && age >= ltc.onset_age && age < ltc.onset_age + ltc.duration_years
      ? ltc.annual_cost * growthBy(s, ltc.extra_inflation, age) : 0;
    years.push({ age, care, medicare: medicare + surcharge, own, longTerm, subsidy, surcharge });
  }
  return years;
}

export const totalOf = (y: HealthYear) => y.care + y.medicare + y.own + y.longTerm;

export interface HealthScale {
  top: number;
  ticks: number[];
  /** Long-term care runs off the top, because it would flatten every other year. */
  cut: boolean;
}

/** A scale that keeps ordinary years readable. */
export function scaleFor(years: HealthYear[]): HealthScale {
  const found = Math.max(...years.map(totalOf));
  // with nothing to show, a money axis would count in cents
  const most = found > 1 ? found : 5000;
  const ordinary = Math.max(...years.map((y) => totalOf(y) - y.longTerm), 0);
  const cut = ordinary > 1 && most > ordinary * 3;
  const top = cut ? ordinary * 1.7 : most * 1.08;
  const unit = 10 ** Math.floor(Math.log10(top / 2));
  const step = [5, 2.5, 2, 1].map((n) => n * unit).find((n) => top / n >= 2)!;
  const ticks: number[] = [];
  for (let v = 0; v <= top * 0.96; v += step) ticks.push(v);
  return { top, ticks, cut };
}
