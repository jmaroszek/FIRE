import { onLight, useTheme } from "../../theme";

/** A plan's color as the page should show it: charts translate their own colors for a light page. */
export function useSwatch(): (color: string) => string {
  const light = useTheme((t) => t.theme === "light");
  return light ? (color) => onLight(color) : (color) => color;
}
