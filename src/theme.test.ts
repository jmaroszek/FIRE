import { describe, expect, it } from "vitest";
import { onLight } from "./theme";

describe("onLight", () => {
  it("translates colors wherever they sit and keeps transparency", () => {
    expect(onLight({ line: { color: "#58a6ff" }, marker: { color: ["#3fb950cc", "red"] } }))
      .toEqual({ line: { color: "#2a78dc" }, marker: { color: ["#1f8f3fcc", "red"] } });
  });
  it("leaves numbers, words and missing values alone", () => {
    const y = [1, 2, null];
    const chart = onLight({ y, name: "Typical", text: undefined });
    expect(chart.y).toBe(y);
    expect(chart.name).toBe("Typical");
  });
});
