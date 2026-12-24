import { describe, expect, it } from "vitest";
import { resolveColors, tint } from "./theme";

const page: Record<string, string> = { "--series-1": "#6d90aa", "--brokerage": "var(--series-1)", "--grid": "rgba(255, 255, 255, 0.5)" };
const lookup = (name: string) => page[name] ?? "";

describe("resolveColors", () => {
  it("finds the value of a name wherever it sits, through other names", () => {
    expect(resolveColors({ line: { color: "var(--brokerage)" }, marker: { color: ["var(--series-1)", "red"] } }, lookup))
      .toEqual({ line: { color: "#6d90aa" }, marker: { color: ["#6d90aa", "red"] } });
  });
  it("mixes a tint, also of a color that is see-through already", () => {
    expect(resolveColors([tint("var(--brokerage)", 20), tint("var(--grid)", 50)], lookup))
      .toEqual(["rgba(109,144,170,0.2)", "rgba(255,255,255,0.25)"]);
  });
  it("leaves numbers, words and missing values alone", () => {
    const y = [1, 2, null];
    const chart = resolveColors({ y, name: "Typical", text: undefined }, lookup);
    expect(chart.y).toBe(y);
    expect(chart.name).toBe("Typical");
  });
});
