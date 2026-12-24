/** Heights for the names at the line ends: as near their lines as they can be without touching. */
export function spreadLabels(wanted: number[], gap: number, max: number): number[] {
  const order = wanted.map((y, i) => ({ y, i })).sort((a, b) => a.y - b.y);
  const placed: number[] = [];
  order.forEach(({ y }, k) => { placed[k] = k ? Math.max(y, placed[k - 1] + gap) : Math.max(y, 0); });
  for (let k = placed.length - 1, limit = max; k >= 0; k--, limit -= gap) placed[k] = Math.min(placed[k], limit);
  const out: number[] = [];
  order.forEach(({ i }, k) => { out[i] = placed[k]; });
  return out;
}
