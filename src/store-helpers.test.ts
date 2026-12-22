import { describe, it, expect } from "vitest";
import type { Scenario } from "./types";
import { normalizeScenario, sweepKey, withRecordedEarnings } from "./store";

// normalizeScenario enforces the "every expense stream inflates at base CPI"
// invariant (the per-stream inflation control was removed from the UI); medical
// streams keep their own CPI+ control and must be left untouched.
describe("normalizeScenario", () => {
  // `housing` is present so the backfill in normalizeScenario is a no-op here —
  // these cases exercise only the expense-stream invariant.
  const withStreams = (expense_streams: unknown[], medical_streams: unknown[] = []) =>
    ({
      expense_streams,
      expense_sections: [],
      medical_streams,
      housing: { enabled: false },
      aca: { coverage_start_age: 0 },
    } as unknown as Scenario);

  it("forces inflates=true and zeroes extra_inflation on expense streams", () => {
    const s = withStreams([{ name: "Rent", annual: 20000, inflates: false, extra_inflation: 0.02 }]);
    const out = normalizeScenario(s);
    expect(out.expense_streams[0].inflates).toBe(true);
    expect(out.expense_streams[0].extra_inflation).toBe(0);
  });

  it("returns the same reference when nothing needs changing", () => {
    const s = {
      ...withStreams([{ id: "expense-1", section_id: "section-1", name: "Rent", annual: 20000, inflates: true, extra_inflation: 0 }]),
      expense_sections: [{ id: "section-1", name: "Expenses", collapsed: false }],
    } as Scenario;
    expect(normalizeScenario(s)).toBe(s);
  });

  it("does not touch medical streams", () => {
    const s = withStreams(
      [{ name: "Rent", annual: 20000, inflates: false, extra_inflation: 0 }],
      [{ name: "Dental", annual: 1500, inflates: true, extra_inflation: 0.015 }],
    );
    const out = normalizeScenario(s);
    expect(out.medical_streams[0].extra_inflation).toBe(0.015);
  });

  it("backfills ACA coverage_start_age on older scenarios", () => {
    const s = { expense_streams: [], expense_sections: [], medical_streams: [], housing: { enabled: false }, aca: {} } as unknown as Scenario;
    expect(normalizeScenario(s).aca.coverage_start_age).toBe(0);
  });

  it("backfills expense sections and stable row ids on older scenarios", () => {
    const s = {
      expense_streams: [
        { name: "Travel", annual: 4000, inflates: true, extra_inflation: 0 },
        { name: "Travel", annual: 8000, inflates: true, extra_inflation: 0 },
      ],
      medical_streams: [],
      housing: { enabled: false },
      aca: { coverage_start_age: 0 },
    } as unknown as Scenario;
    const out = normalizeScenario(s);
    expect(out.expense_sections).toEqual([
      { id: "expense-section-1", name: "Expenses", collapsed: false },
    ]);
    expect(out.expense_streams[0].id).not.toBe(out.expense_streams[1].id);
    expect(out.expense_streams[0].section_id).toBe("expense-section-1");
  });
});

// The success-curve sweep depends on the whole scenario EXCEPT the planned
// retirement age (which only moves the selected point along the curve).
describe("sweepKey", () => {
  it("is invariant to the retirement age", () => {
    const a = { name: "X", retirement_age: 45, allocation: { stocks: 0.6 } } as unknown as Scenario;
    const b = { name: "X", retirement_age: 60, allocation: { stocks: 0.6 } } as unknown as Scenario;
    expect(sweepKey(a)).toBe(sweepKey(b));
  });

  it("changes when any other field changes", () => {
    const a = { name: "X", retirement_age: 45, allocation: { stocks: 0.6 } } as unknown as Scenario;
    const b = { name: "X", retirement_age: 45, allocation: { stocks: 0.7 } } as unknown as Scenario;
    expect(sweepKey(a)).not.toBe(sweepKey(b));
  });
});

it("the earnings record keeps the years a plan was rolled past, and a snapshot's pay wins", () => {
  const year = new Date().getFullYear();
  const s = {
    profile: { birth_year: year - 40 }, inflation: { mean: 0.03 },
    social_security: { benefit_mode: "estimated", recorded_earnings: { 37: 50_000, 38: 52_000 } },
  } as unknown as Scenario;
  const snapshot = { date: `${year - 2}-06-15`, balances: {}, earnings: 60_000 };
  expect(withRecordedEarnings(s, []).social_security.recorded_earnings).toEqual({ 37: 50_000, 38: 52_000 });
  const record = withRecordedEarnings(s, [snapshot]).social_security.recorded_earnings!;
  expect(record[37]).toBe(50_000);
  expect(record[38]).toBeCloseTo(60_000 * 1.03 ** 2);
});
