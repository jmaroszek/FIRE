import { describe, expect, it } from "vitest";
import {
  expenseGroups,
  moveExpenseWithinSection,
  removeExpenseSection,
  scenarioForEngine,
  sortExpensesWithinSections,
} from "./expenseSections";
import type { ExpenseStream, Scenario } from "./types";

const stream = (
  id: string,
  section_id: string | null,
  annual: number,
  start_age = 26,
  essential = false,
): ExpenseStream => ({
  id,
  section_id,
  name: "Travel",
  annual,
  start_age,
  end_age: 90,
  inflates: true,
  extra_inflation: 0,
  is_medical: false,
  essential,
});

const scenario = (): Scenario => ({
  expense_sections: [
    { id: "base", name: "Baseline", collapsed: false },
    { id: "later", name: "Later", collapsed: true },
  ],
  expense_streams: [
    stream("u1", null, 3000),
    stream("b1", "base", 1000, 35, true),
    stream("b2", "base", 5000, 28),
    stream("l1", "later", 2000, 45),
    stream("l2", "later", 7000, 40, true),
  ],
} as unknown as Scenario);

const ids = (s: Scenario) => s.expense_streams.map((e) => e.id);

describe("expense section helpers", () => {
  it("groups unsectioned streams first and preserves manual sections", () => {
    const groups = expenseGroups(scenario());
    expect(groups.map((g) => g.name)).toEqual(["Unsectioned", "Baseline", "Later"]);
    expect(groups[2].collapsed).toBe(true);
  });

  it("sorts by amount within each section without moving streams across sections", () => {
    const sorted = sortExpensesWithinSections(scenario(), (a, b) => b.annual - a.annual);
    expect(ids(sorted)).toEqual(["u1", "b2", "b1", "l2", "l1"]);
    expect(sorted.expense_streams.map((e) => e.section_id)).toEqual([null, "base", "base", "later", "later"]);
  });

  it("sorts by age within each section without moving streams across sections", () => {
    const sorted = sortExpensesWithinSections(scenario(),
      (a, b) => (a.start_age ?? 0) - (b.start_age ?? 0) || b.annual - a.annual);
    expect(ids(sorted)).toEqual(["u1", "b2", "b1", "l2", "l1"]);
  });

  it("sorts essential streams first within each section", () => {
    const sorted = sortExpensesWithinSections(scenario(),
      (a, b) => Number(b.essential) - Number(a.essential) || b.annual - a.annual);
    expect(ids(sorted)).toEqual(["u1", "b1", "b2", "l2", "l1"]);
  });

  it("moves rows only inside their current section", () => {
    const moved = moveExpenseWithinSection(scenario(), "b2", -1);
    expect(ids(moved)).toEqual(["u1", "b2", "b1", "l1", "l2"]);
    expect(moveExpenseWithinSection(moved, "b2", -1)).toBe(moved);
  });

  it("removing a section keeps its streams as unsectioned", () => {
    const removed = removeExpenseSection(scenario(), "base");
    expect(removed.expense_sections.map((s) => s.id)).toEqual(["later"]);
    expect(removed.expense_streams.find((s) => s.id === "b1")?.section_id).toBeNull();
    expect(removed.expense_streams.find((s) => s.id === "b2")?.section_id).toBeNull();
  });

  it("strips UI organization before engine simulation", () => {
    const clean = scenarioForEngine(scenario());
    expect(clean.expense_sections).toEqual([]);
    expect(clean.expense_streams[0]).not.toHaveProperty("id");
    expect(clean.expense_streams[0]).not.toHaveProperty("section_id");
  });

  it("canonicalizes expense order before engine simulation", () => {
    const a = scenarioForEngine(scenario());
    const reversed = scenario();
    reversed.expense_streams = [...reversed.expense_streams].reverse();
    const b = scenarioForEngine(reversed);
    expect(b.expense_streams).toEqual(a.expense_streams);
  });
});
