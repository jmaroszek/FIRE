// Small statistical helpers shared across tabs and charts. One implementation
// each, so a fix or rounding-convention change propagates everywhere.

/** SECURE 2.0 RMD start age by birth year (mirror of the engine rule in
 *  fire_engine/constants.py): 73 if born before 1960, 75 for 1960 and later. */
export function rmdStartAge(birthYear: number): number {
  return birthYear < 1960 ? 73 : 75;
}

/** Median of a list (mean of the two middle values for even n). 0 for empty. */
export function median(xs: number[]): number {
  if (!xs.length) return 0;
  const s = [...xs].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}

/** The p-th percentile (0–100) by nearest-rank on the sorted sample. 0 for empty. */
export function percentile(xs: number[], p: number): number {
  if (!xs.length) return 0;
  const s = [...xs].sort((a, b) => a - b);
  const idx = Math.min(s.length - 1, Math.max(0, Math.round((p / 100) * (s.length - 1))));
  return s[idx];
}

/** Round a raw step up to a "nice" 1 / 2 / 2.5 / 5 × 10ⁿ value, so histogram bin
 *  edges land on natural round numbers (… 250k, 500k, 1M …) instead of 437k. */
export function niceStep(raw: number): number {
  if (raw <= 0) return 1;
  const pow = Math.pow(10, Math.floor(Math.log10(raw)));
  const f = raw / pow;
  const nice = f <= 1 ? 1 : f <= 2 ? 2 : f <= 2.5 ? 2.5 : f <= 5 ? 5 : 10;
  return nice * pow;
}
