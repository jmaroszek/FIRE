import type { ExpenseSection, ExpenseStream, Scenario } from "./types";

export interface ExpenseGroup {
  id: string | null;
  name: string;
  collapsed: boolean;
  manual: boolean;
  streams: ExpenseStream[];
}

const hasText = (v: unknown): v is string =>
  typeof v === "string" && v.trim().length > 0;

const stableId = (prefix: string, index: number, used: Set<string>): string => {
  let id = `${prefix}-${index + 1}`;
  let suffix = 2;
  while (used.has(id)) id = `${prefix}-${index + 1}-${suffix++}`;
  used.add(id);
  return id;
};

export function makeUiId(prefix: string, existing: Iterable<string | null | undefined> = []): string {
  const used = new Set([...existing].filter(hasText));
  for (let i = 0; i < 20; i++) {
    const raw = globalThis.crypto?.randomUUID?.()
      ?? `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
    const id = `${prefix}-${raw}`;
    if (!used.has(id)) return id;
  }
  return stableId(prefix, used.size, used);
}

export function normalizeExpenseOrganization(s: Scenario): Scenario {
  let changed = false;
  let rawSections = Array.isArray((s as Partial<Scenario>).expense_sections)
    ? (s.expense_sections ?? [])
    : [];
  if (!Array.isArray((s as Partial<Scenario>).expense_sections)) changed = true;
  const rawStreams = s.expense_streams ?? [];
  const rawSectionIds = new Set(rawSections.map((section) => section.id).filter(hasText));
  const hasUnsectioned = rawStreams.some((stream) =>
    !hasText(stream.section_id) || !rawSectionIds.has(stream.section_id));
  if (hasUnsectioned && rawStreams.length > 0) {
    const fallbackName = rawSections.length > 0 ? "Unsectioned" : "Expenses";
    const fallbackId = stableId("expense-section", rawSections.length, new Set(rawSectionIds));
    rawSections = [...rawSections, { id: fallbackId, name: fallbackName, collapsed: false }];
    changed = true;
  }

  const usedSectionIds = new Set<string>();
  const expense_sections = rawSections.map((section, i): ExpenseSection => {
    const id = hasText(section.id) && !usedSectionIds.has(section.id)
      ? section.id
      : stableId("expense-section", i, usedSectionIds);
    if (id === section.id) usedSectionIds.add(id);
    const name = hasText(section.name) ? section.name : "New Section";
    const collapsed = Boolean(section.collapsed);
    if (id !== section.id || name !== section.name || collapsed !== section.collapsed) changed = true;
    return { id, name, collapsed };
  });

  const validSectionIds = new Set(expense_sections.map((section) => section.id));
  const fallbackSectionId = hasUnsectioned && expense_sections.length > 0
    ? expense_sections[expense_sections.length - 1].id
    : null;
  const usedExpenseIds = new Set<string>();
  const expense_streams = rawStreams.map((stream, i): ExpenseStream => {
    const id = hasText(stream.id) && !usedExpenseIds.has(stream.id)
      ? stream.id
      : stableId("expense", i, usedExpenseIds);
    if (id === stream.id) usedExpenseIds.add(id);
    const section_id = stream.section_id && validSectionIds.has(stream.section_id)
      ? stream.section_id
      : fallbackSectionId;
    if (id !== stream.id || section_id !== (stream.section_id ?? null)) changed = true;
    return changed && (id !== stream.id || section_id !== (stream.section_id ?? null))
      ? { ...stream, id, section_id }
      : stream;
  });

  return changed ? { ...s, expense_sections, expense_streams } : s;
}

export function scenarioForEngine(s: Scenario): Scenario {
  const engineStreams = (s.expense_streams ?? []).map((stream) => {
    const { id: _id, section_id: _sectionId, ...engineStream } = stream;
    return engineStream;
  });
  const streamKey = (stream: typeof engineStreams[number]) => JSON.stringify([
    stream.name,
    stream.annual,
    stream.start_age ?? null,
    stream.end_age ?? null,
    stream.inflates,
    stream.extra_inflation,
    stream.is_medical,
    stream.essential,
  ]);
  return {
    ...s,
    expense_sections: [],
    life_phases: null,
    expense_streams: engineStreams.sort((a, b) => streamKey(a).localeCompare(streamKey(b))),
  };
}

export function expenseGroups(s: Scenario): ExpenseGroup[] {
  const sections = s.expense_sections ?? [];
  const sectionIds = new Set(sections.map((section) => section.id));
  const streams = s.expense_streams ?? [];
  const unsectioned = streams.filter((stream) => !stream.section_id || !sectionIds.has(stream.section_id));
  return [
    ...(unsectioned.length > 0
      ? [{ id: null, name: "Unsectioned", collapsed: false, manual: false, streams: unsectioned }]
      : []),
    ...sections.map((section) => ({
      id: section.id,
      name: section.name,
      collapsed: section.collapsed,
      manual: true,
      streams: streams.filter((stream) => stream.section_id === section.id),
    })),
  ];
}

export function sortExpensesWithinSections(
  s: Scenario,
  compare: (a: ExpenseStream, b: ExpenseStream) => number,
): Scenario {
  return {
    ...s,
    expense_streams: expenseGroups(s).flatMap((group) => [...group.streams].sort(compare)),
  };
}

export function moveExpenseWithinSection(s: Scenario, expenseId: string, dir: -1 | 1): Scenario {
  const groups = expenseGroups(s).map((group) => ({ ...group, streams: [...group.streams] }));
  for (const group of groups) {
    const i = group.streams.findIndex((stream) => stream.id === expenseId);
    if (i < 0) continue;
    const j = i + dir;
    if (j < 0 || j >= group.streams.length) return s;
    [group.streams[i], group.streams[j]] = [group.streams[j], group.streams[i]];
    return { ...s, expense_streams: groups.flatMap((g) => g.streams) };
  }
  return s;
}

export function moveExpenseSection(s: Scenario, sectionId: string, dir: -1 | 1): Scenario {
  const i = (s.expense_sections ?? []).findIndex((section) => section.id === sectionId);
  const j = i + dir;
  if (i < 0 || j < 0 || j >= (s.expense_sections ?? []).length) return s;
  const expense_sections = [...s.expense_sections];
  [expense_sections[i], expense_sections[j]] = [expense_sections[j], expense_sections[i]];
  return { ...s, expense_sections };
}

export function removeExpenseSection(s: Scenario, sectionId: string): Scenario {
  return {
    ...s,
    expense_sections: (s.expense_sections ?? []).filter((section) => section.id !== sectionId),
    expense_streams: (s.expense_streams ?? []).map((stream) =>
      stream.section_id === sectionId ? { ...stream, section_id: null } : stream),
  };
}

export function newExpenseSection(existing: ExpenseSection[]): ExpenseSection {
  return {
    id: makeUiId("expense-section", existing.map((section) => section.id)),
    name: "New Section",
    collapsed: false,
  };
}

export function newExpenseStream(sectionId: string | null, existing: ExpenseStream[]): ExpenseStream {
  return {
    id: makeUiId("expense", existing.map((stream) => stream.id)),
    section_id: sectionId,
    name: "New Stream",
    annual: 0,
    inflates: true,
    extra_inflation: 0,
    is_medical: false,
    essential: false,
  };
}

export const activeAt = (age: number, start?: number | null, end?: number | null): boolean =>
  (start ?? age) <= age && age <= (end ?? 999);

export function expenseTotalAt(streams: ExpenseStream[], age: number): number {
  return streams
    .filter((stream) => activeAt(age, stream.start_age, stream.end_age))
    .reduce((total, stream) => total + stream.annual, 0);
}

export function expenseEssentialAt(streams: ExpenseStream[], age: number): number {
  return streams
    .filter((stream) => stream.essential && activeAt(age, stream.start_age, stream.end_age))
    .reduce((total, stream) => total + stream.annual, 0);
}
