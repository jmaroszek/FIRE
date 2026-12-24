// The figures behind the Compare tab, worked out from each plan and its results.

import { fmtAbout, fmtMoney, fmtPct } from "../../format";
import { median } from "../../math";
import { partnerDates } from "../../partner";
import { firstYearDraw, invested, isRetired, startAge } from "../../stage";
import type { CompareSlot } from "../../store";
import type { Scenario } from "../../types";

/** The plan that is open follows its edits. It wears the color of words, so it stands apart from the saved ones. */
export const OPEN_ID = "open";
export const OPEN_COLOR = "var(--strong)";

/** The first retirement age that meets the target: "late" when none through 70 does, null while unknown. */
export function earliestAge(slot: CompareSlot): number | "retired" | "late" | null {
  if (isRetired(slot.scenario)) return "retired";
  if (!slot.sweep) return null;
  const { sweep, threshold } = slot.sweep;
  const works = Object.keys(sweep).map(Number).filter((age) => sweep[String(age)] >= threshold);
  return works.length ? Math.min(...works) : "late";
}

export function earliestLabel(slot: CompareSlot): string {
  const age = earliestAge(slot);
  if (age == null) return slot.sweepPending ? "…" : "—";
  return age === "retired" ? "Retired" : age === "late" ? "After 70" : String(age);
}

/** Position of an age in the result's yearly lists, held to the last year. */
const at = (slot: CompareSlot, age: number): number => {
  const i = slot.result.ages.findIndex((a) => a >= age);
  return i < 0 ? slot.result.ages.length - 1 : i;
};

/** A usual year of spending: two years in, once one-time costs of retiring are past. */
export const retiredSpending = (slot: CompareSlot): number =>
  slot.result.expenses_median_real[at(slot, slot.scenario.retirement_age + 2)] ?? 0;

/** What a typical future ends with, in today's dollars, leaving out a home. */
export const leftOver = (slot: CompareSlot): number => slot.result.fan.real.p50[slot.result.fan.real.p50.length - 1] ?? 0;

export type StageOfLife = "work" | "part" | "free";
export interface Stretch { from: number; to: number; stage: StageOfLife }

/** The plan as stretches of life: full pay, some paid work after that, then none. */
export function stretches(s: Scenario): Stretch[] {
  const now = startAge(s);
  const end = s.profile.horizon_age;
  const retire = Math.min(Math.max(s.retirement_age, now), end);
  const partner = partnerDates(s);
  const partnerWorksUntil = partner && s.partner!.income.gross_salary > 0
    ? Math.min(partner.retires, partner.survivorFrom ?? Infinity) : 0;
  const paid = (age: number) => age < partnerWorksUntil || (s.income_streams ?? []).some((x) =>
    x.ss_covered && x.annual > 0 && (x.start_age ?? now) <= age && age <= (x.end_age ?? end));
  const out: Stretch[] = retire > now ? [{ from: now, to: retire, stage: "work" }] : [];
  for (let age = retire; age < end; age++) {
    const stage = paid(age) ? "part" : "free";
    const last = out[out.length - 1];
    if (last?.stage === stage) last.to = age + 1;
    else out.push({ from: age, to: age + 1, stage });
  }
  return out;
}

const STAGE_WORDS: Record<StageOfLife, string> = { work: "working", part: "some paid work", free: "free" };
export const lifeInWords = (s: Scenario): string =>
  stretches(s).map(({ from, to, stage }) => `${STAGE_WORDS[stage]} from ${from} to ${to}`).join(", ");

/** Spending on extras planned at an age, in today's dollars. */
const extrasAt = (s: Scenario, age: number): number => (s.expense_streams ?? []).reduce((sum, x) =>
  sum + (!x.essential && (x.start_age ?? age) <= age && age <= (x.end_age ?? age) ? x.annual : 0), 0);

/** The first year's draw on savings that can be spent without a penalty. */
export function reachableDraw(slot: CompareSlot): number | null {
  const { result: r, scenario } = slot;
  const year = at(slot, scenario.retirement_age + 2);
  const needed = Math.max(0, (r.expenses_median_real[year] ?? 0)
    - (r.ss_income_median_real?.[year] ?? 0) - (r.wages_median_real?.[year] ?? 0));
  const retire = at(slot, scenario.retirement_age);
  const reachable = r.accessibility_fan?.p50?.[retire + 1] ?? r.accessibility_fan?.p50?.[retire] ?? 0;
  return reachable > 0 ? needed / reachable : null;
}

function conversions(s: Scenario): string {
  const rule = s.conversion_rule;
  if (!rule || rule.kind === "none") return "None";
  if (rule.kind === "fixed") return `${fmtMoney(rule.annual_amount)} a year`;
  return rule.bracket_top === "custom" ? `Up to ${fmtMoney(rule.custom_top ?? 0)}`
    : rule.bracket_top === "std_deduction" ? "Up to the standard deduction" : `Fill the ${rule.bracket_top}% bracket`;
}

function spendingRule(s: Scenario): string {
  const rule = s.spending_strategy;
  if (rule.kind === "constant_dollar") return s.guardrails.enabled ? "The plan, trimmed in bad years" : "The plan";
  const rate = rule.rate_mode === "vpw" ? "A rising share of savings" : `${fmtPct(rule.rate, 1)} of savings`;
  return rule.bounded ? `${rate}, within limits` : rate;
}

function home(s: Scenario): string {
  const h = s.housing;
  if (!h?.enabled) return "None";
  return h.owned ? `Owned, ${fmtMoney(h.home_price)}` : `Buy at ${h.purchase_age}, ${fmtMoney(h.home_price)}`;
}

const expectedReturn = ({ allocation: a, market: m }: Scenario): number =>
  a.stocks * m.stocks.real_cagr + a.bonds * m.bonds.real_cagr + a.cash * m.cash.real_cagr;

/** Average pay over the working years, with raises and other jobs. */
function averagePay({ result: r, scenario: s }: CompareSlot): number | null {
  const pay = (r.wages_median_real ?? []).filter((_, i) => r.ages[i] < s.retirement_age);
  return pay.length ? pay.reduce((a, b) => a + b, 0) / pay.length : null;
}

function savingsRate(slot: CompareSlot): number | null {
  const r = slot.result;
  if (isRetired(slot.scenario)) return null;
  const year = Math.max(0, at(slot, slot.scenario.retirement_age) - 1);
  const kept = (r.wages_median_real?.[year] ?? 0) - (r.taxes_median_real?.[year] ?? 0);
  return kept > 0 ? Math.max(0, 1 - (r.expenses_median_real[year] ?? 0) / kept) : null;
}

export interface Row { label: string; info?: string; values: string[] }
type Metric = [label: string, show: (slot: CompareSlot) => string, info?: string];

const CHOICES: Metric[] = [
  ["Retire at", ({ scenario: s }) => (isRetired(s) ? "Retired" : String(s.retirement_age))],
  ["Planning for", ({ scenario: s }) => (s.partner?.enabled ? "Two" : "One")],
  ["Children", ({ scenario: s }) => String(s.children?.length ?? 0)],
  ["Savings today", ({ scenario: s }) => fmtMoney(invested(s))],
  ["Salary today", ({ scenario: s }) => fmtMoney(s.income.gross_salary + (s.income.bonus ?? 0))],
  ["Extras while working", ({ scenario: s }) => (isRetired(s) ? "—" : fmtMoney(extrasAt(s, s.retirement_age - 1)))],
  ["Extras in retirement", ({ scenario: s }) => fmtMoney(extrasAt(s, s.retirement_age + 2))],
  ["Spending follows", ({ scenario: s }) => spendingRule(s)],
  ["Home", ({ scenario: s }) => home(s)],
  ["Moves", ({ scenario: s }) => String(s.relocations?.length ?? 0)],
  ["Claim Social Security at", ({ scenario: s }) => String(s.social_security.claiming_age)],
  ["Share in stocks", ({ scenario: s }) => fmtPct(s.allocation.stocks, 0)],
  ["Return after inflation", ({ scenario: s }) => fmtPct(expectedReturn(s), 1)],
  ["Later mix changes", ({ scenario: s }) => String(s.allocation_schedule?.length ?? 0)],
  ["Roth conversions", ({ scenario: s }) => conversions(s)],
  ["Success to aim for", ({ scenario: s }) => fmtPct(s.sim.success_threshold, 0)],
  ["Leave behind at least", ({ scenario: s }) => fmtMoney(s.sim.legacy_target)],
];

const RESULTS: Metric[] = [
  ["Savings needed to stop today", (s) => (s.mcNumber != null ? fmtAbout(s.mcNumber) : s.mcPending ? "…" : "—"),
    "The FIRE number: what it would take to stop working today and still meet the target."],
  ["Average pay while working", (s) => fmtAbout(averagePay(s))],
  ["Savings rate in the last working year", (s) => fmtPct(savingsRate(s), 0)],
  ["Savings used in the first year", ({ scenario, result }) => fmtPct(firstYearDraw(scenario, result).rate, 1)],
  ["Social Security a year at 67", ({ scenario: { social_security: ss }, result }) => {
    const monthly = (ss.benefit_mode === "estimated" && result.ss_estimated_monthly_at_fra) || ss.monthly_at_fra;
    return monthly > 0 ? fmtAbout(monthly * 12) : "—";
  }],
  ["Biggest drop along the way", ({ result: r }) => fmtPct(r.max_drawdown?.length ? median(r.max_drawdown) : null, 0),
    "How far savings fall from their highest point, in a typical future."],
  ["Years of trimmed spending", ({ result: r }) =>
    (r.spending_distribution?.years_in_cut?.length ? median(r.spending_distribution.years_in_cut).toFixed(0) : "—")],
  ["Shortfall when it fails", ({ result: r }) => fmtAbout(r.failure_magnitude?.median_total_shortfall_real),
    "Spending that goes unpaid over the whole plan, in a typical failure."],
  ["Tax over your life", ({ result: r }) => fmtAbout(r.lifetime_tax?.median_real)],
  ["Average tax rate", ({ result: r }) => fmtPct(r.lifetime_tax?.effective_rate, 1)],
  ["Health insurance over your life", ({ result: r }) => {
    const cost = r.healthcare?.net_cost_real;
    return fmtAbout(cost?.length ? cost.reduce((a, b) => a + (b ?? 0), 0) : null);
  }, "Marketplace premiums after any subsidy, and Medicare surcharges."],
];

const rowsOf = (metrics: Metric[], slots: CompareSlot[]): Row[] =>
  metrics.map(([label, show, info]) => ({ label, info, values: slots.map(show) }));

/** One row for each source of other income, so a part-time job shows by its name. */
function incomeRows(slots: CompareSlot[]): Row[] {
  const names = [...new Set(slots.flatMap((s) => (s.scenario.income_streams ?? []).map((x) => x.name)))];
  return names.map((name) => ({
    label: name,
    values: slots.map(({ scenario: s }) => (s.income_streams ?? []).filter((x) => x.name === name)
      .map((x) => `${fmtMoney(x.annual)}, ${x.start_age ?? startAge(s)} to ${x.end_age ?? s.profile.horizon_age}`)
      .join(" and ") || "—"),
  }));
}

export const differs = (row: Row): boolean => new Set(row.values).size > 1;

export function detailRows(slots: CompareSlot[]): { title: string; rows: Row[] }[] {
  const choices = rowsOf(CHOICES, slots);
  choices.splice(5, 0, ...incomeRows(slots));
  return [{ title: "What you choose", rows: choices }, { title: "What comes of it", rows: rowsOf(RESULTS, slots) }];
}
