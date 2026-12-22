// Dark or light. The choice is kept on this device, and colors live in styles.css.
// Charts are written in the dark palette and translated here when the page is light.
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

/** Each chart color, and the shade of it that reads as well on white. */
const ON_LIGHT: Record<string, string> = {
  "#c9d1d9": "#3a4452", "#2d333b": "#e1e5eb", "#6e7681": "#98a2b0", "#1c2128": "#ffffff", "#0d1117": "#ffffff",
  "#8b949e": "#667181", "#58a6ff": "#2a78dc", "#3fb950": "#1f8f3f", "#56d364": "#1f8f3f", "#7ee787": "#5cb86c",
  "#1a7f37": "#11602a", "#d29922": "#ad7606", "#e3b341": "#cd9720", "#ff7b72": "#d6413a", "#f0883e": "#cf6516",
  "#bc8cff": "#8250df", "#f778ba": "#c93f8b", "#39c5cf": "#148a96",
};

/** A copy of a chart's data or layout in the light palette. Numbers are shared, not copied. */
export function onLight<T>(value: T): T {
  if (typeof value === "string") {
    const found = value.startsWith("#") ? ON_LIGHT[value.slice(0, 7).toLowerCase()] : undefined;
    return (found ? found + value.slice(7) : value) as T;
  }
  if (Array.isArray(value)) {
    return value.some((v) => typeof v === "string" || (v !== null && typeof v === "object")) ? value.map(onLight) as T : value;
  }
  if (value !== null && typeof value === "object" && Object.getPrototypeOf(value) === Object.prototype) {
    return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, onLight(v)])) as T;
  }
  return value;
}
