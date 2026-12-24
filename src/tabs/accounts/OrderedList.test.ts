import { describe, expect, it } from "vitest";
import { movedTo } from "./OrderedList";

describe("movedTo", () => {
  const list = ["a", "b", "c", "d"];
  it("puts an item at its new place and closes the gap", () => {
    expect(movedTo(list, 0, 2)).toEqual(["b", "c", "a", "d"]);
    expect(movedTo(list, 3, 0)).toEqual(["d", "a", "b", "c"]);
  });
  it("stops at either end and leaves the first list alone", () => {
    expect(movedTo(list, 1, 9)).toEqual(["a", "c", "d", "b"]);
    expect(movedTo(list, 1, -4)).toEqual(["b", "a", "c", "d"]);
    expect(list).toEqual(["a", "b", "c", "d"]);
  });
});
