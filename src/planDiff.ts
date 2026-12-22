// What changed between two versions of a plan, in a few words. Used to name saved runs.

import type { Scenario } from "./types";

const total = (list: { annual: number }[] | undefined) => (list ?? []).reduce((sum, x) => sum + x.annual, 0);

/** "+10%" or "−10%"; null when the change is too small to say. */
function percentChange(from: number, to: number): string | null {
  if (from <= 0) return null;
  const pct = Math.round((to / from - 1) * 100);
  return pct === 0 ? null : `${pct > 0 ? "+" : "−"}${Math.abs(pct)}%`;
}

const EARLY_ACCESS = { none: "no early access", rule_of_55: "Rule of 55", sepp: "72(t) payments" } as const;

/** The changes that matter most, largest decisions first. */
export function planChanges(from: Scenario, to: Scenario): string[] {
  const out: string[] = [];
  if (from.retirement_age !== to.retirement_age) out.push(`retire at ${to.retirement_age}`);
  const amounts: [string, number, number][] = [
    ["spending", total(from.expense_streams) + total(from.medical_streams), total(to.expense_streams) + total(to.medical_streams)],
    ["pay", from.income.gross_salary, to.income.gross_salary],
    ["partner's pay", from.partner?.income.gross_salary ?? 0, to.partner?.income.gross_salary ?? 0],
    ["other income", total(from.income_streams), total(to.income_streams)],
    ["savings", total(from.accounts.map((a) => ({ annual: a.balance }))), total(to.accounts.map((a) => ({ annual: a.balance })))],
  ];
  for (const [name, before, after] of amounts) {
    const change = percentChange(before, after);
    if (change) out.push(`${name} ${change}`);
    else if (before <= 0 && after > 0) out.push(`added ${name}`);
  }
  if (from.allocation.stocks !== to.allocation.stocks) out.push(`${Math.round(to.allocation.stocks * 100)}% stocks`);
  if (from.social_security.claiming_age !== to.social_security.claiming_age) {
    out.push(`claim at ${to.social_security.claiming_age}`);
  }
  const before = from.partner, after = to.partner;
  if (Boolean(before?.enabled) !== Boolean(after?.enabled)) out.push(after?.enabled ? "with a partner" : "no partner");
  if (after?.enabled && before?.enabled) {
    if (before.retirement_age !== after.retirement_age) {
      out.push(after.retirement_age == null ? "retire together" : `partner retires at ${after.retirement_age}`);
    }
    if (before.social_security.claiming_age !== after.social_security.claiming_age) {
      out.push(`partner claims at ${after.social_security.claiming_age}`);
    }
    if (before.first_death !== after.first_death || before.first_death_age !== after.first_death_age) {
      out.push(after.first_death === "none" ? "no survivor years" : "new survivor years");
    }
  }
  const kids = [from.children?.length ?? 0, to.children?.length ?? 0];
  if (kids[0] !== kids[1]) out.push(kids[1] === 0 ? "no children" : kids[1] === 1 ? "one child" : `${kids[1]} children`);
  // a move tied to retirement changes its age with it, which is not a second difference
  const moves = (s: Scenario) => JSON.stringify((s.relocations ?? []).map((m) => (m.starts_at_retirement ? { ...m, start_age: null } : m)));
  if (moves(from) !== moves(to)) {
    out.push(to.relocations?.length ? "a move" : "no move");
  }
  const access = to.withdrawal_policy.early_access ?? "none";
  if ((from.withdrawal_policy.early_access ?? "none") !== access) out.push(EARLY_ACCESS[access]);
  if (from.housing?.enabled !== to.housing?.enabled) out.push(to.housing?.enabled ? "with a home" : "no home");
  if (JSON.stringify(from.conversion_rule) !== JSON.stringify(to.conversion_rule)) out.push("new Roth conversions");
  if (JSON.stringify(from.spending_strategy) !== JSON.stringify(to.spending_strategy)) out.push("new spending strategy");
  return out;
}

/** A name for a run of this plan that says how it differs from the last one saved. */
export function runName(plan: string, now: Scenario, last: Scenario | null): string {
  const changes = last ? planChanges(last, now) : [];
  return `${plan}, ${changes.length ? changes.slice(0, 2).join(", ") : `retire at ${now.retirement_age}`}`;
}
