import { describe, expect, it } from "vitest";
import { ageTicks, bandPath, lanesOf, placeLabels, roundTicks, smoothPath } from "./chart";

describe("ticks", () => {
  it("uses round steps and includes zero below and above it", () => {
    expect(roundTicks(0, 20_000_000, 4)).toEqual([0, 5_000_000, 10_000_000, 15_000_000, 20_000_000]);
    expect(roundTicks(-40_000, 260_000, 4)).toEqual([0, 100_000, 200_000]);
  });
  it("has none when there is no range", () => {
    expect(roundTicks(0, 0, 4)).toEqual([]);
  });
  it("names ages every ten years, closer together on a short stretch", () => {
    expect(ageTicks(32, 91)).toEqual([40, 50, 60, 70, 80, 90]);
    expect(ageTicks(71, 92)).toEqual([75, 80, 85, 90]);
  });
});

describe("smoothPath", () => {
  it("passes through its points and stays flat at a peak", () => {
    const path = smoothPath([[0, 0], [30, 10], [60, 0]]);
    expect(path).toBe("M0.0,0.0C10.0,3.3 20.0,10.0 30.0,10.0C40.0,10.0 50.0,3.3 60.0,0.0");
  });
  it("closes a band back along its lower line", () => {
    expect(bandPath([[0, 0], [10, 0]], [[0, 5], [10, 5]])).toBe("M0.0,0.0L10.0,0.0L10.0,5.0L0.0,5.0Z");
  });
});

describe("placeLabels", () => {
  const clear = (marks: { x: number; width: number }[], total: number) => {
    const placed = placeLabels(marks, total);
    placed.forEach((a, i) => {
      expect(a.left).toBeGreaterThanOrEqual(0);
      expect(a.left + marks[i].width).toBeLessThanOrEqual(total);
      placed.forEach((b, j) => {
        if (i === j) return;
        if (a.lane === b.lane) {
          expect(a.left + marks[i].width <= b.left || b.left + marks[j].width <= a.left).toBe(true);
        } else if (b.lane > a.lane) {
          // the line down to b passes a's row
          expect(marks[j].x > a.left + 1 && marks[j].x < a.left + marks[i].width - 1).toBe(false);
        }
      });
    });
    return placed;
  };

  it("keeps labels with room on one row", () => {
    expect(clear([{ x: 0, width: 80 }, { x: 200, width: 80 }], 600).map((p) => p.lane)).toEqual([0, 0]);
  });
  it("separates events of the same year and of crowded years", () => {
    clear([35, 35, 40, 41, 50, 60, 65, 67, 75].map((age) => ({ x: (age - 32) * 18, width: 150 })), 1062);
  });
  it("hangs a crowd of labels on both sides to save rows", () => {
    const ages = [36, 36, 43, 54, 56, 59, 60, 61, 65, 66, 67, 68, 75, 86];
    const placed = clear(ages.map((age) => ({ x: (age - 34) * 19, width: 170 })), 1120);
    expect(lanesOf(placed)).toBeLessThanOrEqual(7);
    expect(new Set(placed.map((p) => p.side))).toEqual(new Set(["left", "right", "over"]));
  });
  it("keeps a label at the end of life inside the chart", () => {
    const [placed] = clear([{ x: 580, width: 150 }], 600);
    expect(placed).toEqual({ lane: 0, left: 450, side: "over" });
  });
  it("handles nothing to place", () => {
    expect(placeLabels([], 600)).toEqual([]);
  });
});
