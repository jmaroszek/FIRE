import { POOL_COLORS } from "../../components/chartShared";
import { onLight, useTheme } from "../../theme";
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

/** The color a kind of account has in every chart, for the page around the charts. */
export function usePoolColor(): (pool: Pool) => string {
  const light = useTheme((t) => t.theme === "light");
  return (pool) => (light ? onLight(POOL_COLORS[pool]) : POOL_COLORS[pool]);
}

export function PoolDot({ pool }: { pool: Pool }) {
  return <i className="pool-dot" style={{ background: usePoolColor()(pool) }} aria-hidden="true" />;
}
