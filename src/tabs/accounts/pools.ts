import type { AccountType } from "../../types";

export const POOLS = ["taxable", "trad", "roth", "hsa", "cash"] as const;
export type Pool = (typeof POOLS)[number];

export const POOL_COLORS: Record<Pool, string> = {
  taxable: "var(--brokerage)", trad: "var(--traditional)", roth: "var(--roth)", hsa: "var(--hsa)", cash: "var(--cash)",
};

const poolOf = (type: AccountType): Pool =>
  type === "taxable" || type === "cash" || type === "hsa" ? type : type.startsWith("trad") ? "trad" : "roth";

/** What is held in each kind of account. */
export function poolBalances(accounts: { type: AccountType; balance: number }[]): Record<Pool, number> {
  const out: Record<Pool, number> = { taxable: 0, trad: 0, roth: 0, hsa: 0, cash: 0 };
  for (const a of accounts) out[poolOf(a.type)] += a.balance;
  return out;
}
