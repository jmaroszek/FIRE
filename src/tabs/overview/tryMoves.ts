// Which suggested changes are worth showing, and what each one is said to do.

import { fmtChance } from "../../format";
import type { LeverMove, LeversResult } from "../../types";

const MOVES_SHOWN = 5;
/** Once a plan meets its target, a smaller change in its odds is not worth a line. */
const WORTH_SHOWING = 0.02;

export interface ShownMove { move: LeverMove; effect: string }

/** "2 years sooner" when a move changes the date, else the odds before and after. Null
 *  when it does not help. */
export function effectOf(move: LeverMove, base: LeversResult, threshold: number): string | null {
  const [was, now] = [base.base_earliest_age, move.earliest_age];
  if (now != null && was != null && now !== was) {
    const years = was - now;
    return years > 0 ? `${years} ${years === 1 ? "year" : "years"} sooner` : null;
  }
  if (now != null && was == null) return `Retire at ${now}`;
  if (move.delta <= 0 || (base.base_success >= threshold && move.delta < WORTH_SHOWING)) return null;
  const [before, after] = [fmtChance(base.base_success), fmtChance(move.success)];
  return before === after ? null : `${before} to ${after}`;
}

export const movesToShow = (levers: LeversResult, threshold: number): ShownMove[] =>
  (levers.moves ?? []).map((move) => ({ move, effect: effectOf(move, levers, threshold) }))
    .filter((m): m is ShownMove => m.effect != null).slice(0, MOVES_SHOWN);
