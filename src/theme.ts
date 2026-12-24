// Dark or light. The choice is kept on this device, and colors live in styles/tokens.css.
// Charts name the same colors as the page ("var(--series-1)"), and are given their values here.
import { create } from "zustand";

export type ThemeChoice = "dark" | "light" | "system";
export type Theme = "dark" | "light";

const KEY = "fire:theme";
const prefersLight = () => globalThis.matchMedia?.("(prefers-color-scheme: light)").matches ?? false;
const resolve = (choice: ThemeChoice): Theme => (choice === "system" ? (prefersLight() ? "light" : "dark") : choice);

function stored(): ThemeChoice {
  try {
    const saved = localStorage.getItem(KEY);
    return saved === "light" || saved === "system" ? saved : "dark";
  } catch { return "dark"; }
}

export const useTheme = create<{ choice: ThemeChoice; theme: Theme; choose: (choice: ThemeChoice) => void }>((set) => ({
  choice: stored(),
  theme: resolve(stored()),
  choose: (choice) => {
    try { localStorage.setItem(KEY, choice); } catch { /* kept for this visit only */ }
    set({ choice, theme: resolve(choice) });
  },
}));

/** Puts the theme on the page and follows the computer's own setting while asked to. */
export function startTheme(): void {
  const paint = (theme: Theme) => { document.documentElement.dataset.theme = theme; };
  paint(useTheme.getState().theme);
  useTheme.subscribe((s) => paint(s.theme));
  globalThis.matchMedia?.("(prefers-color-scheme: light)").addEventListener("change", () => {
    const { choice } = useTheme.getState();
    if (choice === "system") useTheme.setState({ theme: resolve(choice) });
  });
}

/** A see-through version of a color, for the page and for charts alike. */
export const tint = (color: string, percent: number): string => `color-mix(in srgb, ${color} ${percent}%, transparent)`;

type Lookup = (name: string) => string;

function channels(color: string): [number, number, number, number] | null {
  const hex = /^#([0-9a-f]{6})$/i.exec(color)?.[1];
  if (hex) return [0, 2, 4].map((i) => parseInt(hex.slice(i, i + 2), 16)).concat(1) as [number, number, number, number];
  const parts = /^rgba?\(([^)]+)\)$/.exec(color)?.[1].split(",").map(Number);
  return parts && parts.length >= 3 ? [parts[0], parts[1], parts[2], parts[3] ?? 1] : null;
}

/** The value behind a color's name. Plotly draws with values and cannot read the page's. */
export function resolveColor(color: string, lookup: Lookup): string {
  const named = /^var\((--[\w-]+)\)$/.exec(color);
  if (named) return resolveColor(lookup(named[1]).trim(), lookup);
  const mixed = /^color-mix\(in srgb, (.+) ([\d.]+)%, transparent\)$/.exec(color);
  if (!mixed) return color;
  const rgba = channels(resolveColor(mixed[1], lookup));
  return rgba ? `rgba(${rgba[0]},${rgba[1]},${rgba[2]},${+(rgba[3] * Number(mixed[2]) / 100).toFixed(3)})` : color;
}

/** A copy of a chart's data or layout with every color as a value. Numbers are shared, not copied. */
export function resolveColors<T>(value: T, lookup: Lookup): T {
  if (typeof value === "string") return (/^(var|color-mix)\(/.test(value) ? resolveColor(value, lookup) : value) as T;
  if (Array.isArray(value)) {
    return value.some((v) => typeof v === "string" || (v !== null && typeof v === "object"))
      ? value.map((v) => resolveColors(v, lookup)) as T : value;
  }
  if (value !== null && typeof value === "object" && Object.getPrototypeOf(value) === Object.prototype) {
    return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, resolveColors(v, lookup)])) as T;
  }
  return value;
}

/** Reads a color's name from the page, which is already painted in this theme. */
export function pageColors(_theme: Theme): Lookup {
  const page = getComputedStyle(document.documentElement);
  return (name) => page.getPropertyValue(name);
}
