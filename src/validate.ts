// Scenario input validation — catches nonsensical inputs that would otherwise
// produce plausible-looking but wrong projections (garbage in → garbage out).
//
// Pure and UI-agnostic: validateScenario() returns a flat list of issues that
// the app surfaces as a dismissible banner. Issues are advisory by design —
// `error` means the result is almost certainly meaningless (a number the engine
// can't sensibly use); `warning` means "this is probably a mistake, but the run
// is still well-defined." Nothing here blocks a run; this is a personal tool and
// the point is to flag, not to forbid experimentation.

import { ACCOUNT_LABELS } from "./labels";
import type {
  Allocation, AllocationSegment, ConversionRule, ExpenseStream, IncomeStream,
  PoolAllocations, Scenario, WaterfallSegment, WithdrawalPolicy,
} from "./types";

export type IssueLevel = "error" | "warning";

export interface ValidationIssue {
  level: IssueLevel;
  /** Dotted path to the offending field, for the reader to locate it. */
  field: string;
  message: string;
}

const ALLOCATION_EPS = 1e-4;
const RULE_OF_55_AGE = 55;
const MIN_CLAIM_AGE = 62;
const MAX_CLAIM_AGE = 70;

/** stocks + bonds + cash must sum to 1 and none may be negative. */
function checkAllocation(a: Allocation | null | undefined, field: string,
                        out: ValidationIssue[]): void {
  if (!a) return;
  const parts = [["stocks", a.stocks], ["bonds", a.bonds], ["cash", a.cash]] as const;
  for (const [name, v] of parts) {
    if (v < 0) out.push({ level: "error", field: `${field}.${name}`,
      message: `The share in ${name} is below zero.` });
  }
  const sum = a.stocks + a.bonds + a.cash;
  if (Math.abs(sum - 1) > ALLOCATION_EPS) {
    out.push({ level: "error", field,
      message: `Stocks, bonds and cash add up to ${(sum * 100).toFixed(1)}%. They need to make 100%.` });
  }
}

/** Age-keyed schedules must have strictly ascending, non-negative start ages. */
function checkAscendingAges(ages: number[], field: string, out: ValidationIssue[]): void {
  for (let i = 1; i < ages.length; i++) {
    if (ages[i] <= ages[i - 1]) {
      out.push({ level: "warning", field,
        message: `Each change needs a later age than the one before, but ${ages[i]} follows ${ages[i - 1]}.` });
      break;
    }
  }
}

/** A "custom" bracket ceiling needs a positive dollar value to mean anything. */
function checkCustomBracket(top: string | undefined, custom: number | undefined,
                          field: string, out: ValidationIssue[]): void {
  if (top === "custom" && !(typeof custom === "number" && custom > 0)) {
    out.push({ level: "error", field: `${field}.custom_top`,
      message: "A custom limit is chosen, but no amount is entered." });
  }
}

function checkStreamWindow(s: IncomeStream | ExpenseStream, kind: string, index: number,
                          out: ValidationIssue[]): void {
  const row = "id" in s && s.id ? s.id : String(index);
  if (s.start_age != null && s.end_age != null && s.end_age < s.start_age) {
    out.push({ level: "warning", field: `${kind}[${row}]`,
      message: `${s.name || "One row"} ends at ${s.end_age}, before it starts at ${s.start_age}.` });
  }
  if (s.annual < 0) {
    out.push({ level: "warning", field: `${kind}[${row}].annual`,
      message: `${s.name || "One row"} has an amount below zero.` });
  }
}

/** Validate a scenario, returning every issue found (empty = clean). */
export function validateScenario(s: Scenario): ValidationIssue[] {
  const out: ValidationIssue[] = [];
  const startAge = s.sim.start_year - s.profile.birth_year;

  // --- Age timeline: current age < retirement < horizon -------------------
  if (startAge < 0 || startAge > 120) {
    out.push({ level: "error", field: "profile.birth_year",
      message: `A birth year of ${s.profile.birth_year} makes you ${startAge}.` });
  }
  if (s.profile.horizon_age <= startAge) {
    out.push({ level: "error", field: "profile.horizon_age",
      message: `The plan ends at ${s.profile.horizon_age}, but you are already ${startAge}.` });
  }
  if (s.retirement_age > s.profile.horizon_age) {
    out.push({ level: "error", field: "retirement_age",
      message: `You retire at ${s.retirement_age}, after the plan ends at ${s.profile.horizon_age}.` });
  }

  // --- Allocation (base, glidepath, event overrides) ----------------------
  checkAllocation(s.allocation, "allocation", out);
  (s.allocation_schedule ?? []).forEach((seg: AllocationSegment, i) =>
    checkAllocation(seg.allocation, `allocation_schedule[${i}].allocation`, out));
  checkAscendingAges((s.allocation_schedule ?? []).map((seg) => seg.start_age),
    "allocation_schedule", out);
  const checkPools = (pools: PoolAllocations | null | undefined, field: string) => {
    for (const pool of ["taxable", "trad", "roth", "hsa"] as const) {
      checkAllocation(pools?.[pool], `${field}.${pool}`, out);
    }
  };
  checkPools(s.pool_allocations, "pool_allocations");
  (s.pool_allocation_schedule ?? []).forEach((seg, i) =>
    checkPools(seg.pools, `pool_allocation_schedule[${i}].pools`));
  checkAscendingAges((s.pool_allocation_schedule ?? []).map((seg) => seg.start_age),
    "pool_allocation_schedule", out);
  (s.waterfall_schedule ?? []).forEach((seg: WaterfallSegment, i) => {
    if (seg.start_age < startAge)
      out.push({ level: "warning", field: `waterfall_schedule[${i}].start_age`,
        message: `A change is set for age ${seg.start_age}, but you are already ${startAge}.` });
  });
  checkAscendingAges((s.waterfall_schedule ?? []).map((seg) => seg.start_age),
    "waterfall_schedule", out);
  for (const ev of s.events) {
    if (ev.overrides?.allocation)
      checkAllocation(ev.overrides.allocation, `events[${ev.name}].overrides.allocation`, out);
  }

  // --- Bracket ceilings ---------------------------------------------------
  const wp: WithdrawalPolicy = s.withdrawal_policy;
  if (wp.early_access === "rule_of_55" && s.retirement_age < RULE_OF_55_AGE) {
    out.push({ level: "warning", field: "withdrawal_policy.early_access",
      message: `The Rule of 55 needs you to leave work at 55 or later. Retiring at ${s.retirement_age}, your traditional accounts stay locked until 59½.` });
  }
  if (wp.mode === "bracket_filled") checkCustomBracket(wp.bracket_top, wp.custom_top, "withdrawal_policy", out);
  const cr: ConversionRule = s.conversion_rule;
  if (cr.kind === "fill_bracket") checkCustomBracket(cr.bracket_top, cr.custom_top, "conversion_rule", out);

  // --- Social Security ----------------------------------------------------
  const ss = s.social_security;
  if (ss.claiming_age < MIN_CLAIM_AGE || ss.claiming_age > MAX_CLAIM_AGE) {
    out.push({ level: "warning", field: "social_security.claiming_age",
      message: `You can claim from 62 to 70, not at ${ss.claiming_age}.` });
  }
  if (ss.haircut <= 0 || ss.haircut > 1) {
    out.push({ level: "warning", field: "social_security.haircut",
      message: "The share of your benefit that is paid should be above 0% and at most 100%." });
  }

  // --- Children -------------------------------------------------------------
  const children = s.children ?? [];
  const counted = children.length > 0 && s.expense_streams.find((e) =>
    e.annual > 0 && /\b(child(care|ren)?|kids?|daycare|tuition|college)\b/i.test(e.name));
  if (counted) {
    out.push({ level: "warning", field: "expense_streams",
      message: `"${counted.name}" may already be part of what your children cost. Remove one so it is not counted twice.` });
  }
  const fund = s.college_savings;
  if (fund && (fund.balance > 0 || fund.annual_contribution > 0)
    && !children.some((c) => c.college_annual > 0 && c.college_years > 0)) {
    out.push({ level: "warning", field: "college_savings",
      message: "The college fund has no college to pay for, so its money is never used." });
  }

  // --- Partner --------------------------------------------------------------
  const p = s.partner;
  if (p?.enabled) {
    const age = s.sim.start_year - p.birth_year;
    if (age < 16 || age > 110) {
      out.push({ level: "error", field: "partner.birth_year",
        message: `A birth year of ${p.birth_year} makes your partner ${age}.` });
    }
    if (p.social_security.claiming_age < MIN_CLAIM_AGE || p.social_security.claiming_age > MAX_CLAIM_AGE) {
      out.push({ level: "warning", field: "partner.social_security.claiming_age",
        message: `Your partner can claim from 62 to 70, not at ${p.social_security.claiming_age}.` });
    }
    const dies = p.first_death === "you" ? startAge : age;
    if (p.first_death !== "none" && p.first_death_age < dies) {
      out.push({ level: "warning", field: "partner.first_death_age",
        message: `The first death (age ${p.first_death_age}) is in the past.` });
    }
    const spouse = s.income_streams.find((i) => i.annual > 0 && /spouse|partner|wife|husband/i.test(i.name));
    if (spouse && p.income.gross_salary > 0) {
      out.push({ level: "warning", field: `income_streams[${spouse.name}]`,
        message: `"${spouse.name}" looks like your partner's pay, which Assumptions already has. Remove one so it is not counted twice.` });
    }
  }

  // --- Sim settings -------------------------------------------------------
  if (s.sim.n_paths < 1) {
    out.push({ level: "error", field: "sim.n_paths",
      message: "At least one future has to be simulated." });
  }
  if (s.sim.success_threshold <= 0 || s.sim.success_threshold > 1) {
    out.push({ level: "warning", field: "sim.success_threshold",
      message: "The success rate to aim for should be above 0% and at most 100%." });
  }

  // --- Healthcare ---------------------------------------------------------
  if (s.aca?.enabled) {
    // coverage waits for retirement, whatever age is entered
    const acaStart = Math.max(s.aca.coverage_start_age, s.retirement_age);
    // working until it ends leaves nothing to cover
    if (s.aca.coverage_end_age <= acaStart && s.retirement_age < s.aca.coverage_end_age) {
      out.push({ level: "warning", field: "aca.coverage_end_age",
        message: `Your own insurance ends at ${s.aca.coverage_end_age}, before it can start at ${acaStart}.` });
    }
  }

  // --- Money sanity -------------------------------------------------------
  if (s.income.gross_salary < 0) {
    out.push({ level: "error", field: "income.gross_salary",
      message: "Your salary is below zero." });
  }
  s.accounts.forEach((a, i) => {
    if (a.balance < 0)
      out.push({ level: "warning", field: `accounts[${i}].balance`,
        message: `Your ${ACCOUNT_LABELS[a.type]} account has a balance below zero.` });
  });
  s.income_streams.forEach((st, i) => checkStreamWindow(st, "income_streams", i, out));
  s.expense_streams.forEach((st, i) => checkStreamWindow(st, "expense_streams", i, out));
  s.medical_streams.forEach((st, i) => checkStreamWindow(st, "medical_streams", i, out));

  // --- Housing ------------------------------------------------------------
  const h = s.housing;
  if (h?.enabled) {
    if (h.loan_term_years < 1) {
      out.push({ level: "error", field: "housing.loan_term_years",
        message: "The mortgage needs to run for at least a year." });
    }
    if (h.down_payment_pct < 0 || h.down_payment_pct > 1) {
      out.push({ level: "error", field: "housing.down_payment_pct",
        message: `The down payment is ${(h.down_payment_pct * 100).toFixed(0)}%. It should be from 0% to 100%.` });
    }
    if (h.home_price < 0) {
      out.push({ level: "warning", field: "housing.home_price",
        message: "The home price is below zero." });
    }
    if (h.owned && (h.owned_balance ?? 0) > 0
        && (h.owned_payment ?? 0) <= (h.owned_balance ?? 0) * h.mortgage_rate) {
      out.push({ level: "warning", field: "housing.owned_payment",
        message: "The mortgage payment does not cover its interest, so the loan would never be paid off." });
    }
    if (!h.owned && h.purchase_age < startAge) {
      out.push({ level: "warning", field: "housing.purchase_age",
        message: `You buy at ${h.purchase_age}, but you are already ${startAge}. If you own it, choose that you own it now.` });
    }
    const since = h.owned ? startAge - 1 : h.purchase_age;
    if (h.sale_age != null && h.sale_age <= since) {
      out.push({ level: "warning", field: "housing.sale_age",
        message: h.owned ? `The sale at ${h.sale_age} is in the past.` : `You sell at ${h.sale_age}, but only buy at ${h.purchase_age}.` });
    }
    // Double-count guard: the Housing config already generates the mortgage and
    // the property-tax / insurance / maintenance costs. Flag manual rows that
    // duplicate them so the two don't stack.
    const mortgageRe = /mortgage|home\s*loan|house\s*loan/i;
    const homeCostRe = /property\s*tax|home\s*insurance|home\s*maintenance|homeowners?\s*insurance/i;
    (s.liabilities ?? []).forEach((l) => {
      if (mortgageRe.test(l.name))
        out.push({ level: "warning", field: `liabilities[${l.name}]`,
          message: `"${l.name}" looks like a mortgage, which Housing already has. Remove one so it is not counted twice.` });
    });
    s.expense_streams.forEach((e) => {
      if (homeCostRe.test(e.name))
        out.push({ level: "warning", field: `expense_streams[${e.name}]`,
          message: `"${e.name}" is a cost Housing already adds. Remove it so it is not counted twice.` });
    });
    const buyEventRe = /down\s*payment|home\s*purchase|house\s*purchase|buy(ing)?\s*(a\s*)?(house|home)/i;
    s.events.forEach((e) => {
      if (buyEventRe.test(e.name))
        out.push({ level: "warning", field: `events[${e.name}]`,
          message: `"${e.name}" looks like buying a home, which Housing already has. Remove it so it is not counted twice.` });
    });
  }

  return out;
}

/** True when the result cannot be trusted at all. */
export const hasErrors = (issues: ValidationIssue[]): boolean =>
  issues.some((i) => i.level === "error");

/** Where an input lives, and what it is called there. */
export interface Place { tab: string; view: string; label: string }

const PLACES: [prefix: string, tab: string, view: string, label: string][] = [
  ["profile", "assumptions", "you", "Your Life"],
  ["sim", "assumptions", "you", "What Counts As Success"],
  ["sim.n_paths", "assumptions", "advanced", "Simulation"],
  ["partner", "assumptions", "partner", "Your Partner"],
  ["income", "cashflow", "timeline", "Pay"],
  ["income_streams", "cashflow", "timeline", "Income"],
  ["expense_streams", "cashflow", "timeline", "Spending"],
  ["children", "cashflow", "timeline", "Children"],
  ["college_savings", "cashflow", "timeline", "College Fund"],
  ["relocations", "cashflow", "timeline", "Life Events"],
  ["events", "cashflow", "timeline", "Events"],
  ["retirement_age", "cashflow", "timeline", "Retirement Age"],
  ["social_security", "cashflow", "social", "Social Security"],
  ["accounts", "accounts", "balances", "Balances"],
  ["liabilities", "accounts", "balances", "Loans"],
  ["allocation", "accounts", "investments", "Investments"],
  ["allocation_schedule", "accounts", "investments", "Investments"],
  ["pool_allocations", "accounts", "investments", "Investments"],
  ["pool_allocation_schedule", "accounts", "investments", "Investments"],
  ["waterfall", "accounts", "saving", "Saving"],
  ["waterfall_schedule", "accounts", "saving", "Saving"],
  ["withdrawal_policy", "accounts", "withdrawals", "Withdrawals"],
  ["conversion_rule", "accounts", "conversions", "Roth Conversions"],
  ["medical_streams", "healthcare", "costs", "Medical Costs"],
  ["ltc", "healthcare", "costs", "Long-Term Care"],
  ["aca", "healthcare", "insurance", "Insurance"],
  ["irmaa", "healthcare", "insurance", "Medicare"],
  ["housing", "housing", "home", "Your Home"],
];

/** Where to change a field, by its longest matching prefix, or null when it has no clear home. */
export function placeOf(field: string): Place | null {
  const [found] = PLACES.filter(([p]) => field === p || field.startsWith(`${p}.`) || field.startsWith(`${p}[`))
    .sort((a, b) => b[0].length - a[0].length);
  return found ? { tab: found[1], view: found[2], label: found[3] } : null;
}
