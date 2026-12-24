import type { HealthKind } from "../../healthcare";

/** In the order they are stacked. The colors are in healthcare.css. */
export const KINDS: { id: HealthKind; label: string; color: string }[] = [
  { id: "care", label: "Everyday care", color: "var(--health-care)" },
  { id: "medicare", label: "Medicare", color: "var(--health-medicare)" },
  { id: "own", label: "Own insurance", color: "var(--health-own)" },
  { id: "longTerm", label: "Long-term care", color: "var(--health-long-term)" },
];

export const colorOf = (id: HealthKind) => KINDS.find((k) => k.id === id)!.color;
