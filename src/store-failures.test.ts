import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useStore } from "./store";
import type { Scenario } from "./types";

// A stand-in for the engine whose answers, and failures, each test controls.
let down = false;
let answers: Record<string, () => Response>;
let saved: Scenario[];

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });
const plan = (name: string, retirement_age = 50) => ({
  schema_version: 11, name, retirement_age,
  profile: { birth_year: 1990, horizon_age: 90 }, sim: { n_paths: 100, start_year: 2026 },
  inflation: { mean: 0.025 }, expense_streams: [], expense_sections: [], medical_streams: [],
  housing: { enabled: false }, aca: { coverage_start_age: 0 }, accounts: [],
}) as unknown as Scenario;
const settle = (ms = 0) => vi.advanceTimersByTimeAsync(ms);
const edit = (retirement_age: number) => useStore.getState().patchScenario({ retirement_age });

beforeEach(() => {
  vi.useFakeTimers();
  down = false;
  saved = [];
  answers = {
    "GET /health": () => json({ ok: true, schema_version: 11 }),
    "GET /scenarios": () => json([]),
    "GET /snapshots": () => json([]),
    "GET /categories": () => json([]),
    "GET /compare-runs": () => json([]),
    "GET /file-problems": () => json([]),
    "GET /workspace": () => json(plan("Workspace")),
    "GET /defaults": () => json(plan("Example")),
    "PUT /workspace": () => json({ saved: true }),
    "POST /simulate": () => json({ success_rate: 0.9 }),
  };
  vi.stubGlobal("fetch", async (url: string, init?: RequestInit) => {
    if (down) throw new TypeError("Failed to fetch");
    const route = `${init?.method ?? "GET"} ${new URL(url).pathname}`;
    const answer = answers[route]?.() ?? json({ detail: `no ${route}` }, 404);
    if (route === "PUT /workspace" && answer.ok) saved.push(JSON.parse(init!.body as string));
    return answer;
  });
  useStore.setState({ ...useStore.getInitialState() });
});

afterEach(async () => {
  down = false;
  await settle(20_000); // let retries finish, so none leak into the next test
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("opening the app", () => {
  it("opens the Workspace", async () => {
    await useStore.getState().init();
    expect(useStore.getState()).toMatchObject({ engineUp: true, savedAs: "", setup: null });
    expect(useStore.getState().scenario?.name).toBe("Workspace");
  });

  it("offers the setup only on a new install", async () => {
    answers["GET /workspace"] = () => json({ detail: "none" }, 404);
    await useStore.getState().init();
    expect(useStore.getState().setup).toBe("first");
  });

  it("explains a file it cannot open, and opens a plan that works", async () => {
    answers["GET /workspace"] = () => json({ detail: "damaged" }, 409);
    answers["GET /scenarios"] = () => json([{ name: "Broken" }, { name: "Good" }]);
    answers["GET /scenarios/Broken"] = () => json({ detail: "damaged" }, 409);
    answers["GET /scenarios/Good"] = () => json(plan("Good"));
    answers["GET /file-problems"] = () => json(["Your Workspace plan could not be opened."]);
    await useStore.getState().init();
    await settle();
    expect(useStore.getState()).toMatchObject({
      savedAs: "Good", setup: null, notices: ["Your Workspace plan could not be opened."],
    });
  });

  it("does not put the example in place of a Workspace it failed to read", async () => {
    answers["GET /workspace"] = () => json({ detail: "busy" }, 500);
    await useStore.getState().init();
    expect(useStore.getState()).toMatchObject({ engineUp: false, scenario: null });
  });
});

describe("saving", () => {
  beforeEach(() => useStore.getState().init());

  it("says when an edit is not saved, and keeps trying until it is", async () => {
    answers["PUT /workspace"] = () => json({ detail: "The disk is full." }, 500);
    edit(55);
    await settle(600);
    expect(useStore.getState().saveError).toBe("The disk is full.");
    answers["PUT /workspace"] = () => json({ saved: true });
    await settle(4000);
    expect(useStore.getState().saveError).toBeNull();
    expect(saved.map((s) => s.retirement_age)).toEqual([55]);
  });

  it("goes back to unsaved Workspace edits, not to the older file", async () => {
    answers["GET /scenarios/Other"] = () => json(plan("Other"));
    answers["PUT /workspace"] = () => json({ detail: "The disk is full." }, 500);
    edit(56);
    await useStore.getState().load("Other");
    await useStore.getState().load("");
    expect(useStore.getState().scenario?.retirement_age).toBe(56);
  });
});

describe("calculating", () => {
  beforeEach(() => useStore.getState().init());

  it("shows the engine's reason when a plan cannot be calculated", async () => {
    answers["POST /simulate"] = () => json({ detail: "horizon age must be after the current age" }, 400);
    edit(57);
    await settle(600);
    expect(useStore.getState().simError).toBe("horizon age must be after the current age");
    answers["POST /simulate"] = () => json({ success_rate: 0.8 });
    edit(58);
    await settle(600);
    expect(useStore.getState().simError).toBeNull();
  });

  it("picks up where it was when a stopped engine returns", async () => {
    answers["POST /simulate/sweep"] = () => json({ sweep: { 50: 1 }, threshold: 0.9 });
    down = true;
    edit(59);
    void useStore.getState().runSweep();
    await settle(2000);
    expect(useStore.getState()).toMatchObject({ engineLost: true, result: null, sweep: null });
    down = false;
    await settle(8000);
    expect(useStore.getState()).toMatchObject({
      engineLost: false, simError: null, saveError: null,
      result: { success_rate: 0.9 }, sweep: { threshold: 0.9 },
    });
    expect(saved[saved.length - 1].retirement_age).toBe(59);
  });

  it("stops retrying a calculation that keeps bringing the engine down", async () => {
    let tries = 0;
    answers["POST /simulate"] = () => { tries++; throw new TypeError("Failed to fetch"); };
    edit(60);
    await settle(20_000);
    expect(tries).toBe(3);
    expect(useStore.getState().simError).toContain("stopped every time");
    answers["POST /simulate"] = () => json({ success_rate: 0.7 });
    edit(61);
    await settle(600);
    expect(useStore.getState()).toMatchObject({ simError: null, result: { success_rate: 0.7 } });
  });

  it("reports a failed action once, and ignores superseded requests", () => {
    const { reportFailure } = useStore.getState();
    reportFailure(new Error("That name is taken."));
    reportFailure(new Error("That name is taken."));
    reportFailure(new DOMException("superseded", "AbortError"));
    expect(useStore.getState().notices).toEqual(["That name is taken."]);
    useStore.getState().dismissNotice("That name is taken.");
    expect(useStore.getState().notices).toEqual([]);
  });
});
