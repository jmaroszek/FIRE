import { describe, it, expect, vi } from "vitest";
import { cancelLatest, latest } from "./latest";

describe("latest", () => {
  it("only starts the newest of a burst", async () => {
    const start = vi.fn(async (__: AbortSignal) => "done");
    const calls = [1, 2, 3].map(() => latest("sweep", start, 5));
    const settled = await Promise.allSettled(calls);
    expect(settled.map((r) => r.status)).toEqual(["rejected", "rejected", "fulfilled"]);
    expect(start).toHaveBeenCalledTimes(1);
  });

  it("aborts a request that is already running", async () => {
    let signal: AbortSignal | undefined;
    const running = latest("surface", (s) => {
      signal = s;
      return new Promise((_, reject) => s.addEventListener("abort", () => reject(new Error("aborted"))));
    }, 0);
    await vi.waitFor(() => expect(signal).toBeDefined());
    cancelLatest("surface");
    await expect(running).rejects.toThrow("aborted");
  });

  it("keeps different kinds independent", async () => {
    const results = await Promise.all(["a", "b"].map((tag) => latest(tag, async () => tag, 0)));
    expect(results).toEqual(["a", "b"]);
  });
});
