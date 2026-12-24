import type { HealthKind } from "../../healthcare";

/** In the order they are stacked. The colors are in healthcare.css. */
export const KINDS: { id: HealthKind; label: string; color: string }[] = [
  { id: "care", label: "Everyday Care", color: "var(--health-care)" },
  { id: "medicare", label: "Medicare", color: "var(--health-medicare)" },
  { id: "own", label: "Own Insurance", color: "var(--health-own)" },
  { id: "longTerm", label: "Long-Term Care", color: "var(--health-long-term)" },
];

export const colorOf = (id: HealthKind) => KINDS.find((k) => k.id === id)!.color;
