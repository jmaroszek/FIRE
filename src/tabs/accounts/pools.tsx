import { POOL_COLORS } from "../../components/chartShared";
import type { AccountType, WithdrawalSource } from "../../types";

export const POOLS = ["taxable", "trad", "roth", "hsa", "cash"] as const;
export type Pool = (typeof POOLS)[number];

export const poolOf = (type: AccountType | WithdrawalSource): Pool =>
  type === "taxable" || type === "cash" || type === "hsa" ? type : type.startsWith("trad") ? "trad" : "roth";

/** What is held in each kind of account. */
export function poolBalances(accounts: { type: AccountType; balance: number }[]): Record<Pool, number> {
  const out: Record<Pool, number> = { taxable: 0, trad: 0, roth: 0, hsa: 0, cash: 0 };
  for (const a of accounts) out[poolOf(a.type)] += a.balance;
  return out;
}

export const poolColor = (pool: Pool): string => POOL_COLORS[pool];

export function PoolDot({ pool }: { pool: Pool }) {
  return <i className="pool-dot" style={{ background: poolColor(pool) }} aria-hidden="true" />;
}
