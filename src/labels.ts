// Shared display names for account types and withdrawal sources.

import type { AccountType, WithdrawalSource } from "./types";

export const ACCOUNT_LABELS: Record<AccountType, string> = {
  taxable: "Brokerage",
  trad_401k: "Traditional 401k",
  trad_ira: "Traditional IRA",
  roth_ira: "Roth IRA",
  roth_401k: "Roth 401k",
  hsa: "HSA",
  cash: "Cash",
};

export const SOURCE_LABELS: Record<WithdrawalSource, string> = {
  cash: "Cash",
  taxable: "Brokerage",
  roth_basis: "Roth, What You Put In",
  roth_matured_conversions: "Roth, Converted 5+ Years Ago",
  trad: "Traditional",
  hsa: "HSA, From 65",
  roth_earnings: "Roth, Growth",
};

// The five tax pools accounts merge into. Distinct taxonomy from AccountType
// (which has per-account granularity) and WithdrawalSource (which splits Roth).
export const POOL_LABELS: Record<string, string> = {
  taxable: "Brokerage", trad: "Traditional", roth: "Roth", hsa: "HSA", cash: "Cash",
};
