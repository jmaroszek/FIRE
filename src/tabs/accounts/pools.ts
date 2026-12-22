import type { AccountType } from "../../types";

export const POOLS = ["taxable", "trad", "roth", "hsa", "cash"] as const;
export type Pool = (typeof POOLS)[number];

export const POOL_COLORS: Record<Pool, string> = {
  taxable: "#2f6db5", trad: "#9a6b1f", roth: "#2c7d42", hsa: "#7a57b8", cash: "#56606f",
};

const poolOf = (type: AccountType): Pool =>
  type === "taxable" || type === "cash" || type === "hsa" ? type : type.startsWith("trad") ? "trad" : "roth";

/** What is held in each kind of account. */
export function poolBalances(accounts: { type: AccountType; balance: number }[]): Record<Pool, number> {
  const out: Record<Pool, number> = { taxable: 0, trad: 0, roth: 0, hsa: 0, cash: 0 };
  for (const a of accounts) out[poolOf(a.type)] += a.balance;
  return out;
}
