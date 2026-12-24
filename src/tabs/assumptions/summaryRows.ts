// Every number the plan stands on, grouped by the tab where it is changed.

import { fmtMoney, fmtPct } from "../../format";
import { currentSpending } from "../../stage";
import type { Tab } from "../../store";
import type { Scenario, SimulateResult } from "../../types";
import { sourceOf } from "./returns";

export interface SummaryRow { label: string; value: string; view?: string }
export interface SummaryGroup { title: string; tab: Tab; rows: SummaryRow[] }

const several = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
const SOURCE = { history: "Real history", shifted: "History, own averages", own: "Own averages" } as const;

export function summaryOf(s: Scenario, result: SimulateResult | null): SummaryGroup[] {
  const total = (items: { balance: number }[] | undefined) => (items ?? []).reduce((sum, x) => sum + x.balance, 0);
  const { conversion_rule: rule, social_security: ss, spending_strategy: spend, market } = s;
  const partner = s.partner?.enabled ? s.partner : null;
  const three = (o: { stocks: number; bonds: number; cash: number }, digits: number) =>
    [o.stocks, o.bonds, o.cash].map((v) => fmtPct(v, digits)).join(" / ");
  const benefit = (mode: string | undefined, entered: number, estimate: number | undefined) =>
    `${mode === "estimated" ? (estimate == null ? "…" : fmtMoney(estimate)) : fmtMoney(entered)} a month`;
  const ownMixes = Object.values(s.pool_allocations ?? {}).some(Boolean) || (s.pool_allocation_schedule ?? []).length > 0;
  const laterMixes = (s.allocation_schedule ?? []).length;
  const source = sourceOf(s);
  const home = s.housing?.enabled ? s.housing : null;
  const rows = (...all: (SummaryRow | false | null)[]) => all.filter((r): r is SummaryRow => Boolean(r));

  return [
    { title: "You", tab: "assumptions", rows: rows(
      { label: "Born", value: String(s.profile.birth_year), view: "you" },
      { label: "Retire at", value: String(s.retirement_age), view: "you" },
      { label: "Plan until", value: String(s.profile.horizon_age), view: "you" },
      partner && { label: "Partner born", value: String(partner.birth_year), view: "partner" },
      { label: "Taxes filed", value: partner ? "Jointly" : "Single", view: "you" },
      { label: "State income tax", value: fmtPct(s.profile.state_tax_rate), view: "you" },
      { label: "Success to aim for", value: fmtPct(s.sim.success_threshold, 0), view: "you" },
      s.sim.legacy_target > 0 && { label: "Leave behind", value: fmtMoney(s.sim.legacy_target), view: "you" },
    ) },
    { title: "Markets", tab: "assumptions", rows: rows(
      { label: "Returns", value: SOURCE[source], view: "market" },
      // history brings its own returns, so the entered ones would mislead
      source !== "history" && { label: "Stocks / bonds after inflation", view: "market",
        value: `${fmtPct(market.stocks.real_cagr)} / ${fmtPct(market.bonds.real_cagr)}` },
      { label: "Cash after inflation", value: fmtPct(market.cash.real_cagr), view: "market" },
      { label: source === "own" ? "Inflation" : "Inflation for raises", value: fmtPct(s.inflation.mean), view: "market" },
      { label: "Fund fees", value: fmtPct(market.expense_ratio, 2), view: "market" },
      { label: "Futures tried", value: s.sim.n_paths.toLocaleString("en-US"), view: "advanced" },
    ) },
    { title: "Cash flow", tab: "cashflow", rows: rows(
      { label: "Salary", value: fmtMoney(s.income.gross_salary), view: "timeline" },
      partner && partner.income.gross_salary > 0 && { label: "Partner's salary", value: fmtMoney(partner.income.gross_salary), view: "timeline" },
      { label: "Other income", value: (s.income_streams ?? []).length ? several(s.income_streams.length, "source") : "None", view: "timeline" },
      { label: "Living costs this year", value: fmtMoney(currentSpending(s)), view: "timeline" },
      { label: "Spending rule", view: "spending", value: spend.kind === "constant_dollar" ? "Follow my plan"
        : `Percent of savings, ${spend.rate_mode === "vpw" ? "rising" : "fixed"}` },
      { label: "Social Security at 67", view: "social", value: benefit(ss.benefit_mode, ss.monthly_at_fra, result?.ss_estimated_monthly_at_fra) },
      { label: "Claimed at", value: String(ss.claiming_age), view: "social" },
      (s.children ?? []).length > 0 && { label: "Children", value: String(s.children!.length), view: "timeline" },
      (s.relocations ?? []).length > 0 && { label: "Moves", value: String(s.relocations!.length), view: "timeline" },
    ) },
    { title: "Accounts", tab: "accounts", rows: rows(
      { label: "Savings", value: fmtMoney(total(s.accounts)), view: "balances" },
      { label: "Loans", value: fmtMoney(total(s.liabilities)), view: "balances" },
      { label: "Stocks / bonds / cash", value: three(s.allocation, 0), view: "investments" },
      laterMixes > 0 && { label: "Later changes to the mix", value: String(laterMixes), view: "investments" },
      ownMixes && { label: "Some accounts", value: "have their own mix", view: "investments" },
      { label: "Roth conversions", view: "conversions", value: rule.kind === "none" ? "None"
        : rule.kind === "fixed" ? `${fmtMoney(rule.annual_amount ?? 0)} a year`
        : rule.bracket_top === "custom" ? `Up to ${fmtMoney(rule.custom_top ?? 0)}`
        : rule.bracket_top === "std_deduction" ? "The untaxed amount" : `Fill the ${rule.bracket_top}% bracket` },
    ) },
    { title: "Healthcare", tab: "healthcare", rows: rows(
      { label: "Insurance subsidy", value: s.aca.enabled ? "On" : "Off" },
      { label: "Medicare surcharge", value: s.irmaa.enabled ? "On" : "Off" },
      { label: "Medical paid from HSA", value: fmtPct(s.hsa.utilization, 0) },
      { label: "Long-term care", value: s.ltc?.enabled ? `${fmtMoney(s.ltc.annual_cost)} a year` : "None" },
    ) },
    { title: "Housing", tab: "housing", rows: rows(
      { label: "Home", value: !home ? "None in the plan" : fmtMoney(home.home_price), view: "home" },
      home && !home.owned && { label: "Bought at", value: String(home.purchase_age), view: "home" },
      home && home.sale_age != null && { label: "Sold at", value: String(home.sale_age), view: "home" },
    ) },
  ];
}
