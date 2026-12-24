// The parts of a life that are taxed differently, for the charts on the Taxes tab.

export interface TaxStage {
  /** First and last age in this part of the plan. */
  from: number;
  to: number;
  label: string;
}

/** Splits the simulated ages where the kind of income changes. A change at or before the
 *  first age has already happened, and one that never comes is null. */
export function taxStages(ages: number[], at: {
  retirement: number; claiming: number | null; required: number | null;
}): TaxStage[] {
  if (!ages.length) return [];
  const first = ages[0], last = ages[ages.length - 1];
  const changes = [
    { age: -Infinity, label: "Working" },
    { age: at.retirement, label: "Retired" },
    { age: at.claiming ?? Infinity, label: "Social Security" },
    { age: at.required ?? Infinity, label: "Required Withdrawals" },
  ].filter((c) => c.age <= last).map((c) => ({ ...c, age: Math.max(c.age, first) }));
  // sort() is stable, so of two changes at one age the later kind of income names the stage
  changes.sort((a, b) => a.age - b.age);
  return changes
    .filter((c, i) => changes[i + 1]?.age !== c.age)
    .map((c, i, kept) => ({ from: c.age, to: (kept[i + 1]?.age ?? last + 1) - 1, label: c.label }));
}

/** The total of a yearly series over some of its ages. */
export const sumOver = (ages: number[], values: number[], from: number, to: number): number =>
  ages.reduce((sum, age, i) => (age >= from && age <= to ? sum + (values[i] ?? 0) : sum), 0);
