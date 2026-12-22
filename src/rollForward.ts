// Bring a saved plan up to a later start year.
//
// Every dollar input is in the plan's own start-year dollars, and growth compounds
// from that year. Moving the start year alone would quietly shrink the plan, so this
// restates each figure in the new year's dollars at the plan's assumed inflation and
// applies the raises the plan already expected. Account balances are the exception:
// only the owner knows what the market did, so they stay put for the user to update.

import { annualPayment } from "./housing";
import type {
  Allocation, ExpenseStream, FireEvent, HousingConfig, Income, IncomeStream, Liability, Partner, Scenario,
} from "./types";

/** Years between the plan's start and `year`; zero when the plan is current. */
export function yearsBehind(s: Scenario, year: number): number {
  return Math.max(year - s.sim.start_year, 0);
}

/** One year's raise beyond inflation, as a factor. */
const realGrowth = (growth: number, mode: "nominal" | "real", inflation: number): number =>
  mode === "nominal" ? (1 + growth) / (1 + inflation) : 1 + growth;

/** The job as the plan has it `years` from the start, with every raise, New Salary and
 *  other job change dated up to `lastChange` in force. Pay is in start-year dollars. */
function jobAfter(s: Scenario, years: number, lastChange: number): { income: Income; allocation?: Allocation } {
  const mean = s.inflation.mean;
  const yearOf = (e: FireEvent) =>
    (e.age != null ? s.profile.birth_year + e.age : e.year ?? Infinity) - s.sim.start_year;
  const changes = s.events
    .filter((e) => e.kind === "regime_change" && e.overrides && yearOf(e) >= 0 && yearOf(e) <= lastChange)
    .sort((a, b) => yearOf(a) - yearOf(b));

  const income = { ...s.income };
  let allocation: Allocation | undefined;
  let at = 0;
  const growTo = (t: number) => {
    const real = realGrowth(income.real_growth, income.growth_mode, mean);
    income.gross_salary *= real ** (t - at);
    if (income.bonus != null) income.bonus *= real ** (t - at);
    at = t;
  };
  for (const change of changes) {
    growTo(yearOf(change));
    const o = change.overrides!;
    income.gross_salary = o.gross_salary ?? income.gross_salary;
    income.real_growth = o.salary_real_growth ?? income.real_growth;
    income.employer_match_pct = o.employer_match_pct ?? income.employer_match_pct;
    if (o.allocation) {
      const when = yearOf(change) + s.sim.start_year - s.profile.birth_year;
      const now = years + s.sim.start_year - s.profile.birth_year;
      const glideMovedOn = (s.allocation_schedule ?? [])
        .some((seg) => seg.start_age > when && seg.start_age <= now);
      allocation = glideMovedOn ? undefined : o.allocation;
    }
  }
  growTo(years);
  return { income, allocation };
}

/** The home `years` on. One bought in that time becomes a home already owned. */
function homeAfter(h: HousingConfig, years: number, oldAge: number, mean: number): HousingConfig {
  const growth = (1 + mean) * (1 + h.appreciation_real);
  const moved = {
    ...h,
    home_price: Math.round(h.home_price * growth ** years),
    insurance_annual: Math.round(h.insurance_annual * (1 + mean) ** years),
  };
  if (!h.enabled) return moved;
  const bought = h.owned ? 0 : Math.max(h.purchase_age - oldAge, 0) + 1; // payments start the year after
  if (bought > years) return moved;
  const price = h.home_price * growth ** Math.max(bought - 1, 0);
  let balance = h.owned ? h.owned_balance ?? 0 : price * (1 - h.down_payment_pct);
  let payment = h.owned ? h.owned_payment ?? 0 : annualPayment(balance, h.mortgage_rate, h.loan_term_years);
  let rate = h.mortgage_rate;
  for (let paid = 0; paid < years - bought; paid++) {
    if (!h.owned && h.loan_type === "arm" && paid === h.arm_fixed_years) {
      rate = h.arm_reset_rate;
      payment = annualPayment(balance, rate, Math.max(h.loan_term_years - paid, 1));
    }
    balance = Math.max(balance * (1 + rate) - payment, 0);
  }
  return {
    ...moved, owned: true, mortgage_rate: rate,
    owned_balance: Math.round(balance), owned_payment: Math.round(payment),
    owned_purchase_price: h.owned ? h.owned_purchase_price ?? h.home_price : Math.round(price),
  };
}

/** The partner `years` on: their raises, and those years added to their earnings record. */
function partnerAfter(p: Partner, years: number, startYear: number, yourAge: number, yourRetirement: number,
                      mean: number, dollars: (v: number) => number): Partner {
  const age = startYear - p.birth_year;
  const stops = p.retirement_age ?? yourRetirement + age - yourAge;
  const raise = realGrowth(p.income.real_growth, p.income.growth_mode, mean);
  const record: Record<number, number> = {};
  for (const [at, amount] of Object.entries(p.social_security.recorded_earnings ?? {})) record[Number(at)] = dollars(amount);
  for (let t = 0; t < years && age + t < stops; t++) {
    const pay = (p.income.gross_salary + (p.income.bonus ?? 0)) * raise ** t;
    if (record[age + t] === undefined && pay > 0) record[age + t] = dollars(pay);
  }
  return {
    ...p,
    income: { ...p.income, gross_salary: dollars(p.income.gross_salary * raise ** years),
      bonus: dollars((p.income.bonus ?? 0) * raise ** years) },
    social_security: { ...p.social_security, monthly_at_fra: dollars(p.social_security.monthly_at_fra),
      prior_avg_earnings: dollars(p.social_security.prior_avg_earnings ?? 0), recorded_earnings: record },
  };
}

export function rollForward(s: Scenario, year: number): Scenario {
  const years = yearsBehind(s, year);
  if (years === 0) return s;

  const oldAge = s.sim.start_year - s.profile.birth_year;
  const mean = s.inflation.mean;
  const price = (1 + mean) ** years;
  const dollars = (v: number) => Math.round(v * price);
  const maybe = (v: number | null | undefined) => (v == null ? v : dollars(v));
  const job = jobAfter(s, years, years - 1); // a change due this year is still ahead
  const income = (i: IncomeStream): IncomeStream => {
    const yearsPaid = Math.max(years - Math.max((i.start_age ?? oldAge) - oldAge, 0), 0);
    const real = realGrowth(i.real_growth, i.growth_mode, mean);
    return { ...i, annual: dollars(i.annual * real ** yearsPaid) };
  };
  const expense = (e: ExpenseStream): ExpenseStream => {
    const extra = (1 + e.extra_inflation) ** years;
    return { ...e, annual: Math.round(e.annual * (e.inflates ? price * extra : extra)) };
  };
  const loan = (l: Liability): Liability => {
    const yearsPaid = years - Math.max((l.start_age ?? oldAge) - oldAge, 0);
    if (yearsPaid <= 0) return l; // not taken out yet
    let balance = l.balance;
    for (let k = 0; k < yearsPaid; k++) {
      balance = Math.max(balance * (1 + l.interest_rate) - l.annual_payment, 0);
    }
    return { ...l, balance: Math.round(balance) };
  };
  const event = (e: FireEvent): FireEvent => ({
    ...e,
    amount: dollars(e.amount),
    overrides: e.overrides
      ? { ...e.overrides, gross_salary: maybe(e.overrides.gross_salary) }
      : e.overrides,
  });

  // The years that just passed become part of the Social Security record.
  const record: Record<number, number> = {};
  for (const [age, amount] of Object.entries(s.social_security.recorded_earnings ?? {})) {
    record[Number(age)] = dollars(amount);
  }
  for (let age = oldAge; age < oldAge + years && age < s.retirement_age; age++) {
    const { income: then } = jobAfter(s, age - oldAge, age - oldAge);
    if (record[age] === undefined && then.gross_salary > 0) {
      record[age] = dollars(then.gross_salary + (then.bonus ?? 0));
    }
  }
  const steps = (list: Scenario["waterfall"]) => list.map((w) => ({ ...w, amount: maybe(w.amount) }));

  return {
    ...s,
    sim: { ...s.sim, start_year: year, legacy_target: dollars(s.sim.legacy_target) },
    income: {
      ...job.income,
      gross_salary: dollars(job.income.gross_salary),
      bonus: job.income.bonus == null ? job.income.bonus : dollars(job.income.bonus),
    },
    ...(job.allocation ? {
      allocation: job.allocation,
      allocation_schedule: (s.allocation_schedule ?? []).filter((seg) => seg.start_age > oldAge + years),
    } : {}),
    income_streams: s.income_streams.map(income),
    expense_streams: s.expense_streams.map(expense),
    medical_streams: s.medical_streams.map(expense),
    liabilities: s.liabilities.map(loan),
    events: s.events.map(event),
    waterfall: steps(s.waterfall),
    waterfall_schedule: s.waterfall_schedule?.map((seg) => ({ ...seg, steps: steps(seg.steps) })),
    withdrawal_policy: {
      ...s.withdrawal_policy,
      cash_buffer: dollars(s.withdrawal_policy.cash_buffer),
      custom_top: dollars(s.withdrawal_policy.custom_top ?? 0),
    },
    conversion_rule: {
      ...s.conversion_rule,
      annual_amount: dollars(s.conversion_rule.annual_amount),
      custom_top: dollars(s.conversion_rule.custom_top ?? 0),
    },
    social_security: {
      ...s.social_security,
      monthly_at_fra: dollars(s.social_security.monthly_at_fra),
      prior_avg_earnings: dollars(s.social_security.prior_avg_earnings ?? 0),
      recorded_earnings: record,
    },
    hsa: { ...s.hsa, cash_buffer: dollars(s.hsa.cash_buffer) },
    aca: {
      ...s.aca,
      benchmark_annual: dollars(s.aca.benchmark_annual),
      actual_annual: dollars(s.aca.actual_annual),
      fpl_base_single: dollars(s.aca.fpl_base_single),
    },
    irmaa: {
      ...s.irmaa,
      brackets: s.irmaa.brackets.map((b) => ({
        magi_threshold: dollars(b.magi_threshold), annual_surcharge: dollars(b.annual_surcharge),
      })),
    },
    ltc: s.ltc && { ...s.ltc, annual_cost: Math.round(s.ltc.annual_cost * price * (1 + s.ltc.extra_inflation) ** years) },
    housing: s.housing && homeAfter(s.housing, years, oldAge, mean),
    ...(s.children ? { children: s.children.map((c) => ({ ...c, annual_cost: dollars(c.annual_cost),
      childcare_annual: dollars(c.childcare_annual), college_annual: dollars(c.college_annual) })) } : {}),
    // The balance is left for the owner to update, like every account.
    ...(s.college_savings ? { college_savings: { ...s.college_savings,
      annual_contribution: dollars(s.college_savings.annual_contribution) } } : {}),
    partner: s.partner && partnerAfter(s.partner, years, s.sim.start_year, oldAge, s.retirement_age, mean, dollars),
  };
}
