// Currency and percent formatting — the single source of truth for number display.
// UI components re-export fmtMoney/fmtPct from here so existing call sites that
// import them from "./components/ui" keep working.

/** Currency, e.g. $1,234. Null/non-finite → em dash. `digits` caps decimals. */
export const fmtMoney = (v: number | null | undefined, digits = 0): string =>
  v == null || !isFinite(v)
    ? "—"
    : v.toLocaleString("en-US", {
        style: "currency", currency: "USD",
        maximumFractionDigits: digits, minimumFractionDigits: 0,
      });

/** An amount where room is short: 38500 → "$38.5k", 1200000 → "$1.2M". */
export const fmtShort = (v: number): string => {
  const [n, unit] = Math.abs(v) >= 999_500 ? [v / 1e6, "M"] : Math.abs(v) >= 1000 ? [v / 1e3, "k"] : [v, ""];
  return `$${n.toLocaleString("en-US", { maximumFractionDigits: unit && Math.abs(n) < 100 ? 1 : 0 })}${unit}`;
};

/** A simulated amount, rounded to three figures: more would promise a precision it does not have. */
export const fmtAbout = (v: number | null | undefined): string =>
  fmtMoney(v == null || !isFinite(v) ? v : Number(v.toPrecision(3)));

/** Percent of a fraction, e.g. 0.05 → "5.0%". Null/non-finite → em dash. */
export const fmtPct = (v: number | null | undefined, digits = 1): string =>
  v == null || !isFinite(v) ? "—" : `${(v * 100).toFixed(digits)}%`;

/** A success rate that never rounds up to certainty: 0.9997 → "over 99.9%". */
export const fmtRate = (v: number): string => (v < 1 && v >= 0.9995 ? "over 99.9%" : fmtPct(v));

/** How far a rate moved, in points: -0.173 → "17.3 points lower". */
export const fmtMove = (delta: number, digits = 1): string => {
  const points = Math.abs(delta * 100).toFixed(digits);
  return Number(points) === 0 ? "no change" : `${points} ${points === "1" ? "point" : "points"} ${delta > 0 ? "higher" : "lower"}`;
};

/** A chance in whole percent that never rounds up to certainty: 0.996 → "over 99%". */
export const fmtChance = (v: number): string =>
  v < 1 && v >= 0.995 ? "over 99%" : v > 0 && v < 0.005 ? "under 1%" : fmtPct(v, 0);

/** Compact currency for chart tooltips, where the value is always finite. */
export const fmtTipMoney = (v: number): string => fmtMoney(v);

/** A number at rest in an input: 110000 → "110,000". */
export const fmtInput = (v: number): string =>
  v.toLocaleString("en-US", { maximumFractionDigits: 10 });

/** A typed number, forgiving "$", commas and spaces. Null while it is not one yet. */
export function parseInput(text: string): number | null {
  const bare = text.replace(/[$,\s]/g, "");
  if (!/^[-+]?(\d+\.?\d*|\.\d+)$/.test(bare)) return null;
  return Number(bare);
}

/** One arrow-key step, kept within the input's limits and free of float dust. */
export function stepInput(
  v: number, direction: 1 | -1, limits: { step?: number; min?: number; max?: number },
): number {
  const next = Number((v + direction * (limits.step ?? 1)).toFixed(10));
  return Math.min(limits.max ?? Infinity, Math.max(limits.min ?? -Infinity, next));
}

/** The name a plan is stored under: the server keeps only what is safe in a file name. */
export const planFileName = (name: string) => name.replace(/[^A-Za-z0-9 _-]/g, "").trim();
