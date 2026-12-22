// What the plan has coming in and going out each year, worked out from the inputs alone so
// that it can follow a drag. Today's dollars, before tax, and without markets: the engine's
// projection stays the answer, this is only the shape of the plan.

import { childCostsAt } from "./family";
import { housingDerived } from "./housing";
import { partnerDates } from "./partner";
import { claimingShare } from "./quickPlan";
import { activeIn, lifeOf, startOf, priceLevelAt } from "./timeline";
import type { FireEvent, Income, Scenario, SimulateResult } from "./types";

const realRaise = (growth: number, mode: "nominal" | "real", inflation: number) =>
  mode === "nominal" ? (1 + growth) / (1 + inflation) : 1 + growth;

export const eventAge = (s: Scenario, ev: FireEvent): number =>
  ev.age ?? (ev.year ?? s.sim.start_year) - s.profile.birth_year;

/** Every age at which a repeating event happens, the first one included. */
export function occurrences(s: Scenario, ev: FireEvent): number[] {
  const first = eventAge(s, ev);
  if (ev.kind !== "recurring_flow") return [first];
  const every = Math.max(Math.round(ev.interval_years ?? 1), 1);
  const out: number[] = [];
  for (let age = first; age <= Math.min(ev.end_age ?? Infinity, s.profile.horizon_age); age += every) out.push(age);
  return out;
}

/** Your own pay by year while you work: salary and bonus, raises and new salaries included. */
export function payByYear(s: Scenario): number[] {
  const { now, retire } = lifeOf(s);
  const job: Income = { ...s.income };
  const changes = s.events.filter((e) => e.kind === "regime_change" && e.overrides);
  const pay: number[] = [];
  for (let age = now; age < retire && age <= s.profile.horizon_age; age++) {
    if (age > now) {
      const raise = realRaise(job.real_growth, job.growth_mode, s.inflation.mean);
      job.gross_salary *= raise;
      job.bonus = (job.bonus ?? 0) * raise;
    }
    for (const change of changes.filter((e) => eventAge(s, e) === age)) {
      job.gross_salary = change.overrides!.gross_salary ?? job.gross_salary;
      job.real_growth = change.overrides!.salary_real_growth ?? job.real_growth;
    }
    pay.push(job.gross_salary + (job.bonus ?? 0));
  }
  return pay;
}

export interface Benefits {
  /** Your yearly benefit once claimed, and your partner's. */
  own: number;
  partner: number;
}

/** Share of a spousal benefit paid when it starts at this age: 25/36 of a percent less for
 *  each month before 67, and 5/12 beyond three years. */
const spouseShare = (age: number) => {
  const months = Math.max(67 - age, 0) * 12;
  return 1 - Math.min(months, 36) * 25 / 3600 - Math.max(months - 36, 0) * 5 / 1200;
};

/** Yearly Social Security once you have both claimed, with the lower earner brought up to half
 *  of the other's full benefit. An estimated benefit needs a result. */
export function benefitsOf(s: Scenario, result: SimulateResult | null): Benefits {
  const monthly = (ss: Scenario["social_security"], estimate: number | undefined) =>
    (ss.benefit_mode === "estimated" ? estimate ?? 0 : ss.monthly_at_fra);
  const yearly = 12 * (s.social_security.haircut ?? 1);
  const claim = s.social_security.claiming_age;
  const full = monthly(s.social_security, result?.ss_estimated_monthly_at_fra);
  const own = full * claimingShare(claim);
  const dates = partnerDates(s);
  if (!dates) return { own: own * yearly, partner: 0 };
  const theirs = s.partner!.social_security;
  const theirFull = monthly(theirs, result?.partner_ss_estimated_monthly_at_fra);
  const both = Math.max(claim, dates.claims);
  const topUp = (mine: number, claimed: number, other: number, from: number) =>
    Math.max(other / 2 - mine * Math.max(claimingShare(claimed), 1), 0) * spouseShare(from);
  return {
    own: (own + topUp(full, claim, theirFull, both)) * yearly,
    partner: (theirFull * claimingShare(theirs.claiming_age)
      + topUp(theirFull, theirs.claiming_age, full, both - dates.offset)) * yearly,
  };
}

export function moneyByYear(s: Scenario, benefits: Benefits): { income: number[]; spending: number[] } {
  const { now, horizon } = lifeOf(s);
  const inflation = s.inflation.mean;
  const own = payByYear(s);
  const dates = partnerDates(s);
  const spouse = s.partner;
  const home = s.housing ? housingDerived(s.housing, now, horizon) : null;
  const loans = (s.liabilities ?? []).map((l) => {
    const from = Math.max(l.start_age ?? now, now);
    let owed = l.balance;
    const paid = new Map<number, number>();
    for (let age = from; age <= horizon && owed > 0.5; age++) {
      owed *= 1 + l.interest_rate;
      const payment = Math.min(l.annual_payment, owed);
      if (payment <= 0) break;
      owed -= payment;
      paid.set(age, payment);
    }
    return paid;
  });
  const income: number[] = [];
  const spending: number[] = [];
  for (let age = now; age <= horizon; age++) {
    const t = age - now;
    const alone = dates?.survivorFrom != null && age >= dates.survivorFrom;
    const youGone = alone && spouse!.first_death === "you";
    const partnerGone = alone && spouse!.first_death === "partner";
    let earned = youGone ? 0 : own[t] ?? 0;
    if (dates && !partnerGone && age < dates.retires) {
      earned += (spouse!.income.gross_salary + (spouse!.income.bonus ?? 0))
        * realRaise(spouse!.income.real_growth, spouse!.income.growth_mode, inflation) ** t;
    }
    for (const stream of s.income_streams ?? []) {
      if (activeIn(stream, age)) {
        earned += stream.annual * realRaise(stream.real_growth, stream.growth_mode, inflation)
          ** (age - Math.max(startOf(stream, lifeOf(s)), now));
      }
    }
    const yours = age >= s.social_security.claiming_age ? benefits.own : 0;
    const theirs = dates && age >= dates.claims ? benefits.partner : 0;
    income.push(earned + (alone ? Math.max(yours, theirs) : yours + theirs));

    let out = childCostsAt(s, age);
    const living = priceLevelAt(s.relocations, age) * (alone ? spouse!.survivor_spending : 1);
    for (const e of s.expense_streams) if (activeIn(e, age)) out += e.annual * living;
    for (const e of s.medical_streams ?? []) {
      if (activeIn(e, age)) out += e.annual * (1 + e.extra_inflation) ** t * (alone ? 0.5 : 1);
    }
    for (const e of home?.expenses ?? []) if (e.startAge <= age && age <= e.endAge) out += e.annualToday;
    // loan payments are fixed, so inflation makes them lighter each year
    const cheaper = (1 + inflation) ** -t;
    if (home && age >= home.mortgage.startAge + (s.housing!.owned ? 0 : 1)
      && age < home.mortgage.payoffAge + (s.housing!.owned ? 0 : 1)
      && (s.housing!.sale_age == null || age < s.housing!.sale_age)) {
      // a home bought later has its loan in that year's dollars
      const bought = s.housing!.owned ? 0 : home.mortgage.startAge - now;
      out += home.mortgage.annualPaymentToday * cheaper * (1 + inflation) ** bought;
    }
    for (const loan of loans) out += (loan.get(age) ?? 0) * cheaper;
    const care = s.ltc;
    if (care?.enabled && age >= care.onset_age && age < care.onset_age + care.duration_years) {
      out += care.annual_cost * (1 + care.extra_inflation) ** t;
    }
    spending.push(out);
  }
  for (const ev of s.events) {
    if (ev.kind !== "one_time_flow" && ev.kind !== "recurring_flow") continue;
    for (const age of occurrences(s, ev)) {
      const t = age - now;
      if (t < 0 || t >= spending.length) continue;
      if (ev.amount < 0) income[t] -= ev.amount; else spending[t] += ev.amount;
    }
  }
  return { income, spending };
}
