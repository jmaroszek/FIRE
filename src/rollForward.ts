// Bring a saved plan up to a later start year.
//
// Every dollar input is in the plan's own start-year dollars, and growth compounds
// from that year. Moving the start year alone would quietly shrink the plan, so this
// restates each figure in the new year's dollars at the plan's assumed inflation and
// applies the raises the plan already expected. Account balances are the exception:
// only the owner knows what the market did, so they stay put for the user to update.

import type { ExpenseStream, FireEvent, IncomeStream, Liability, Scenario } from "./types";

/** Years between the plan's start and `year`; zero when the plan is current. */
export function yearsBehind(s: Scenario, year: number): number {
  return Math.max(year - s.sim.start_year, 0);
}

export function rollForward(s: Scenario, year: number): Scenario {
  const years = yearsBehind(s, year);
  if (years === 0) return s;

  const oldAge = s.sim.start_year - s.profile.birth_year;
  const mean = s.inflation.mean;
  const price = (1 + mean) ** years;
  const dollars = (v: number) => Math.round(v * price);
  const maybe = (v: number | null | undefined) => (v == null ? v : dollars(v));
  // nominal raises already include inflation; real raises come on top of it
  const raise = (growth: number, mode: "nominal" | "real") =>
    (mode === "nominal" ? 1 + growth : (1 + growth) * (1 + mean)) ** years;

  const pay = raise(s.income.real_growth, s.income.growth_mode);
  const income = (i: IncomeStream): IncomeStream => {
    const started = i.start_age == null || i.start_age <= oldAge;
    return { ...i, annual: started ? Math.round(i.annual * raise(i.real_growth, i.growth_mode)) : dollars(i.annual) };
  };
  const expense = (e: ExpenseStream): ExpenseStream => {
    const extra = (1 + e.extra_inflation) ** years;
    return { ...e, annual: Math.round(e.annual * (e.inflates ? price * extra : extra)) };
  };
  const loan = (l: Liability): Liability => {
    if (l.start_age != null && l.start_age > oldAge) return l; // not taken out yet
    let balance = l.balance;
    for (let k = 0; k < years; k++) {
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
    if (record[age] === undefined && s.income.gross_salary > 0) {
      record[age] = dollars(s.income.gross_salary + (s.income.bonus ?? 0));
    }
  }
  const steps = (list: Scenario["waterfall"]) => list.map((w) => ({ ...w, amount: maybe(w.amount) }));

  return {
    ...s,
    sim: { ...s.sim, start_year: year, legacy_target: dollars(s.sim.legacy_target) },
    income: {
      ...s.income,
      gross_salary: Math.round(s.income.gross_salary * pay),
      bonus: s.income.bonus == null ? s.income.bonus : Math.round(s.income.bonus * pay),
    },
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
    housing: s.housing && {
      ...s.housing,
      home_price: Math.round(s.housing.home_price * price * (1 + s.housing.appreciation_real) ** years),
      insurance_annual: dollars(s.housing.insurance_annual),
    },
  };
}
