# Under the Hood

This page is for the engineering-curious. FIRE is a desktop app with a real simulation
engine behind it, and a few of its design choices are worth showing off: how a
thousand-path Monte Carlo stays interactive under a slider, how the gnarly tax
interactions get solved, and how every result stays perfectly reproducible.

---

## The shape of the system

FIRE is **one simulation engine, many views.** Everything hangs off a single versioned
data object — a **Scenario** (profile, accounts, market model, cash-flow rules, events,
settings) — which flows from a React UI, over local HTTP, to a pure-Python engine and
back.

```mermaid
flowchart LR
    subgraph shell["Tauri desktop shell"]
        UI["React + TypeScript + Plotly<br/>(src/)<br/>Zustand store · one Scenario"]
    end
    subgraph side["Local sidecar"]
        API["FastAPI<br/>(server/)<br/>127.0.0.1:8765"]
    end
    subgraph eng["Simulation engine"]
        E["fire_engine<br/>(pure Python + NumPy)<br/>vectorized Monte Carlo"]
    end
    UI -- "POST /simulate (Scenario JSON)" --> API
    API -- "results: fans, success, bridge, taxes…" --> UI
    API --> E
    E --> API
    shell -. "spawns sidecar, injects port" .-> side
```

The three layers each have a clear job. The **React frontend** is all presentation and
input — no financial logic lives there beyond formatting. The **FastAPI sidecar** is a
thin HTTP wrapper that turns a Scenario into results. The **engine** is where the actual
modeling happens, and it's deliberately a pure Python package with no web or UI
dependencies — which means it's independently testable and could be driven from a
notebook or a script just as easily as from the app. The Tauri shell packages the whole
thing as a native desktop app and spawns the Python sidecar as a local subprocess.

The sidecar's surface is small and predictable. A single `POST /simulate` turns a
Scenario into the full result set — percentile fans, success and its confidence interval,
pool balances, accessibility and bridge series, the conversion ladder, RMDs, survival and
drawdown distributions, healthcare costs, and the tax-rate series. A handful of focused
endpoints back the on-demand analyses — the retirement-age `sweep`, the `freedom` numbers
(FIRE and Coast), `max-spend`, the success `surface`, the `sensitivity` tornado, the
`stress` / `bridge-crash` / `tax-regime` stress tests, and `ladder-savings` — plus plain
CRUD for scenarios, saved runs, snapshots, and categories. A scenario the engine rejects
comes back as a clean `400`, never an opaque `500`. Everything persists as plain JSON
under the app-data folder (the live workspace, named scenarios, saved runs, snapshots,
categories), so your data is inspectable and portable, not locked in a database.

A guiding principle across the codebase: **one home per concept.** Shared constants,
number formatting, the color/label system, and the chart wrapper are each defined once
and imported everywhere, rather than re-implemented per tab.

---

## The engine: a vectorized annual loop

At its core the engine walks the plan **year by year**, and within each year runs a
fixed order of operations: resolve life events and the active asset allocation → take any
required distributions → let the HSA pay medical costs → realize taxable gains from any
rebalancing → **solve the year's taxes and cash flow** → apply contributions or
withdrawals → grow each pool at its own blended return → record the results.

That "solve the year's taxes and cash flow" step is the interesting one, and it's the
crux of the whole model:

> Taxes depend on withdrawals, withdrawals depend on the tax owed on them, Social
> Security taxation depends on total income, and ACA/IRMAA depend on MAGI — a circular
> system with no closed-form answer. The engine resolves it with a **fixed-point
> iteration** (income → taxes → cash flow → withdrawals → conversions → ACA/IRMAA
> feedback), repeated until the numbers stop changing. It runs up to six passes but
> **breaks early the moment the state converges**, which is the common case — so the
> expensive loop rarely runs to its limit.

### Why it feels instant

The reason you can drag a retirement-age slider and watch every chart update is that the
whole simulation is **vectorized across paths with NumPy.** The engine doesn't loop over
a thousand simulated lifetimes one at a time; it advances all of them together as array
operations. The result: roughly **2,000 paths × 65 years in about 185 milliseconds** on
a normal laptop — fast enough that recompute-on-edit feels live rather than like a
"Calculate" button.

A second trick keeps *comparisons* honest and cheap. The market paths are sampled once
into a reusable object, so the retirement-age sweep and the FIRE-number search all run
against the **exact same simulated markets** — differences between them reflect the
*decision*, not fresh random noise.

---

## Determinism and reproducibility

For a financial model, "the same inputs give the same answer" isn't a nice-to-have —
it's the difference between a tool you can trust and a slot machine. FIRE takes it
seriously in three ways.

**Seeded runs.** Every simulation is driven by an explicit random seed, so a scenario
always produces exactly the same numbers. When you see a chart change, you changed an
input — never sampling drift.

**A versioned schema.** Every saved Scenario is tagged with a schema version (currently
**v10**). New fields are added as optional with sensible defaults, so an old saved plan
loads unchanged, and the sidecar refuses only files *newer* than it understands. The
TypeScript types on the frontend mirror the Python schema and are kept in lockstep.

**Saved Runs as frozen artifacts.** The [Compare tab](01-the-payoff.md)
is built on this: a saved run is a complete, immutable simulation *output* — its inputs,
its seed, its results, and your notes — so a comparison you made months ago still holds
exactly, and a run computed on an older engine is clearly badged as such.

---

## The frontend: a "question workbench"

The UI is React + TypeScript + [Zustand](https://github.com/pmndrs/zustand) for state,
with Plotly for charts. The organizing idea — call it a **question workbench** — is that
each tab answers exactly one question, and *the inputs that drive a chart live right next
to it.* Your salary sits beside your savings-rate readout; the conversion ladder sits
beside the liquidity chart it feeds. There's no monolithic settings screen, and the left
nav is ordered as a journey (Setup → Plan → Decide) rather than an alphabetical list of
forms.

Underneath, a single Zustand store holds the one Scenario object plus every on-demand
analysis bundle. Edits **debounce-resimulate** (about 250 ms after you stop typing) and
**autosave** to a workspace file, so nothing is lost and the app never blocks on a
"save" step. Every tab subscribes through fine-grained selectors and charts are memoized,
so editing one slice doesn't re-render unrelated views — which is what keeps a data-dense
UI responsive.

Because it's all one Scenario object, every edit flows through the same
save / dirty-tracking / compare machinery automatically. Pure "what-if" knobs (a stress
size, a rent-vs-buy figure) are kept as local UI state so they never pollute the saved
plan.

---

## Testing and quality

The financial logic is covered by **over 200 Python tests** (across ~26 modules): hand-
computed tax cases against the current year's brackets, closed-form checks on compounding
and spend-down, Roth-ladder seasoning and RMD math, the contribution-waterfall and
allocation-glidepath schedules, conservation invariants, ACA/IRMAA, long-term care, the
spending strategies, the Social-Security torpedo, and a Trinity-study replication (4% /
30-year / 75-25 reproducing the classic ~94% success on the bootstrap) — plus the full
API surface. A separate **vitest** suite covers the pure frontend logic that feeds
displayed numbers: formatting, math helpers, input validation, and store helpers.

Input validation runs on both sides of the wire: the engine rejects hard, plan-breaking
inputs (a non-positive horizon, an allocation that doesn't sum to 100%) with a clean
error, and the frontend mirrors and extends those checks as non-blocking advisory
warnings in a banner — so a questionable input is flagged without stopping you from
exploring.

---

## The stack, in one table

| Layer | Technology | Role |
|-------|-----------|------|
| Shell | Tauri (Rust) | Packages the app; spawns the Python sidecar as a subprocess |
| Frontend | React · TypeScript · Zustand · Plotly | Presentation, input, and charts |
| Sidecar | FastAPI · Uvicorn (Python) | Thin HTTP wrapper over the engine, on localhost |
| Engine | Python · NumPy · Pandas · Pydantic | Vectorized Monte Carlo, the tax solve, all financial logic |
| Data | Shiller 1871–2022 series; IRS/SSA tax tables | Historical returns and current-year tax parameters |

---

That's the whole tour — from the retirement verdict on the [Freedom tab](01-the-payoff.md)
down to the NumPy arrays that produce it. If you'd like the financial reasoning behind the
numbers, the [modeling page](04-financial-modeling.md) has it; if you want to see it in
motion, the [walkthrough](02-building-the-plan.md) starts at the inputs.

**← Back to the [overview](../README.md)**
