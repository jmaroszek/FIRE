# Under the Hood

The earlier pages show what FIRE does. This one is about how it can do those things
without turning into a spreadsheet with nicer charts.

The app has to answer a surprisingly hard question quickly: if you change one assumption,
what happens across thousands of possible futures, dozens of tax years, several account
types, healthcare rules, Social Security, home equity, and a pre-59½ liquidity bridge?
That is the part I want to show here: the machinery that makes the app fast, reproducible,
and detailed enough to trust.

## The Shape of the App

FIRE is built around one object: a `Scenario`. That scenario contains the whole plan —
profile, accounts, market assumptions, income, expenses, tax strategy, housing, healthcare,
events, and simulation settings. The React app edits it, the local API runs it, and the
Python engine turns it into charts.

```mermaid
flowchart LR
    subgraph shell["Tauri desktop shell"]
        UI["React + TypeScript + Plotly<br/>(src/)<br/>one Scenario in Zustand"]
    end
    subgraph side["Local sidecar"]
        API["FastAPI<br/>(server/)<br/>local HTTP API"]
    end
    subgraph eng["Simulation engine"]
        E["fire_engine<br/>(Python + NumPy)<br/>vectorized Monte Carlo"]
    end
    UI -- "Scenario JSON" --> API
    API -- "charts and metrics" --> UI
    API --> E
    E --> API
    shell -. "starts bundled engine process" .-> side
```

That separation matters. The frontend is responsible for editing, validation, and charts.
The FastAPI sidecar is a thin local wrapper plus JSON persistence. The engine is where the
financial model lives, and it is deliberately a normal Python package rather than code
tangled into the UI. That makes the hardest part of the app testable without opening a
browser.

The installed desktop app is packaged with Tauri. In development, the Python sidecar can
run on its own; in the packaged app, Tauri starts the bundled server as a child process.
Plans, saved runs, snapshots, and categories are stored as plain JSON in the app-data
folder, which keeps the data easy to inspect and move.

## The Simulation Engine

The engine runs the plan one year at a time, but it does not simulate one lifetime at a
time. Each account pool is a NumPy array: taxable, traditional, Roth, HSA, cash, tax basis,
conversion cohorts, taxes, shortfalls, and result series all advance together across every
Monte Carlo path.

That is why the app can feel interactive. A current local benchmark for the default
scenario is about 2,000 paths over 65 years in roughly 300 ms. That is fast enough that
changing an input can update the projection directly, instead of making the app feel like
it needs a big Calculate button.

Inside each simulated year, the engine follows the same order:

1. Resolve the active salary, income streams, asset allocation, and life events.
2. Take required minimum distributions and let the HSA pay eligible medical costs.
3. Price taxable gains created by withdrawals or rebalancing.
4. Solve taxes, cash flow, withdrawals, contributions, conversions, ACA subsidies, and
   IRMAA feedback together.
5. Apply the converged plan, grow each account pool, and record the year.

Step 4 is the knot. Taxes depend on withdrawals, but withdrawals depend on taxes.
Conversions change ordinary income. Social Security taxation depends on provisional
income. ACA subsidies and IRMAA depend on MAGI. There is not a clean one-line formula for
that whole system, so the engine solves it as a fixed point: it loops through taxes, cash
flow, withdrawals, conversions, and healthcare feedback until the numbers stop changing.

That annual loop is also where the account rules get serious. Roth money follows the IRS
ordering rules: contributions first, then seasoned conversion principal, then earnings.
Each Roth conversion rung has its own five-year clock. Taxable withdrawals preserve cost
basis proportionally. Changing the taxable allocation realizes long-term gains on the sold
fraction. Traditional withdrawals can be capped to fill a tax bracket, and the Roth
conversion ladder shares that same ordinary-income ceiling instead of pretending the room
exists twice.

## The Market Model

The default market model is **Historical Bootstrap**, the mode described on the
[Assumptions](03-assumptions.md) page. It resamples real annual stock, bond, and inflation
history from Shiller's dataset, going back to 1871.

The detail that matters under the hood is how it samples. It uses a stationary block
bootstrap, drawing geometric-length blocks of real history rather than isolated years.
Stock returns, bond returns, and inflation are sampled together, so the model keeps the
historical relationships between them. That is important because ugly retirement years
often come in clusters: stocks fall, bonds may not save you, and inflation can rise at the
same time.

There is also a parametric mode with lognormal real returns and AR(1) inflation. That mode
is useful when you want direct control over the mean and volatility, but the default is
history-first because early retirement is so sensitive to sequence risk.

## Honest Comparisons

Every stochastic run has a seed, so the same scenario gives the same result. That is the
baseline for trust. But FIRE goes a step further: when it compares choices, it tries to
reuse the same market paths.

The retirement-age sweep, Monte Carlo FIRE number, max-spend search, sensitivity analysis,
Roth-ladder savings, and tax-law stress tests all reuse shared paths where the question
allows it. That means the difference between two lines is mostly the decision you changed,
not a fresh lucky or unlucky draw from the market.

The success surface uses the same idea for speed. For one retirement age, the engine tiles
the same market paths into several blocks and tests multiple spending levels in a single
run. The chart still compares each spending level against the same markets, but the grid
is much cheaper to compute.

## Turning Paths Into Answers

A raw Monte Carlo result is just a pile of arrays. The useful part is turning those arrays
into questions a person actually cares about.

The metrics layer is what does that. It computes the net-worth fans, success probability,
Wilson confidence interval, bridge diagnostics, Roth conversion schedule, RMD schedule,
lifetime tax, failure depth, age at ruin, ending estate, spending fulfillment, max
drawdown, and sequence-risk views. It also powers the decision tools: earliest safe
retirement age, FIRE and Coast numbers, max sustainable spending, sensitivity tornadoes,
and stress tests.

The bridge metrics are a good example of why this layer exists. The headline success rate
can tell you whether the plan survives, but it does not tell you *why* a plan fails. The
bridge analysis separates early-retirement liquidity failures from late-life longevity
failures, then sizes the liquid money needed for the first five retirement years. That is
the difference between "90% success" and "this plan is fine overall, but the first decade
is fragile."

## The Frontend

The frontend follows the same idea as the rest of the docs: each tab answers one question,
and the inputs that drive the answer live next to the chart. Underneath, a single Zustand
store holds the active scenario, the latest simulation, and the on-demand analyses.

Edits debounce the main simulation by about 250 ms. Cached results are keyed by the exact
request body, and the cache key includes both the scenario schema version and a separate
result-cache version. That means a chart can load instantly when the inputs have not
changed, but old math cannot silently survive a model change.

Longer-running analyses use input keys and request sequence numbers. If you change the
plan while an old request is still running, the late response is ignored rather than
painted over the newer scenario. It is a small piece of plumbing, but it matters in a UI
where the user is supposed to explore quickly.

Saved Runs use the same philosophy. A saved run is not just a name and a screenshot; it is
the scenario, seed, path count, result, notes, schema version, and result-cache version
frozen together. That is why the [Compare](02-compare.md) tab can treat old runs as real
artifacts instead of loose memories.

## Testing and Verification

The test suite is where the app earns a lot of its trust. The engine currently has 229
tests across 25 modules, plus 22 FastAPI sidecar tests and 75 Vitest cases for frontend
logic.

The most important tests are not snapshots. They are small, hand-checkable claims about
the math:

- Tax tests cover ordinary brackets, standard deduction, FICA, long-term capital-gain
  stacking, inflation-indexed brackets, and the Social Security provisional-income
  thresholds that are not indexed for inflation.
- Account tests cover Roth seasoning, withdrawal order, cost basis, contribution
  waterfalls, RMDs, HSA behavior, taxable rebalancing gains, and bracket-filled
  withdrawals.
- Modeling tests cover compounding, mortgage amortization, spend-down, spending
  guardrails, Social Security estimates, ACA and IRMAA feedback, bridge failures, and
  the historical bootstrap.
- Invariant tests check that disabled features are real no-ops, that conservation holds
  where it should, and that a Trinity-style 4% rule replication lands in the expected
  neighborhood.
- API and frontend tests cover validation errors, saved scenarios, saved runs, snapshots,
  categories, formatting, input validation, and stale-analysis handling.

Validation happens on both sides of the wire. The frontend warns about questionable inputs
without getting in your way. The engine rejects inputs that make the simulation meaningless
or unsafe to run, such as an impossible horizon or an allocation that does not sum to 100%,
and the API returns a clean 400 instead of a mysterious crash.

## Stack

| Layer | Technology | Role |
|-------|------------|------|
| Shell | Tauri + Rust | Native desktop package; starts and stops the bundled sidecar |
| Frontend | React, TypeScript, Zustand, Plotly | Editing, state, validation, and charts |
| Sidecar | FastAPI + Uvicorn | Local HTTP API and JSON persistence |
| Engine | Python, NumPy, Pydantic | Vectorized simulation, tax/account model, metrics |
| Data | Shiller 1871-2022 series, IRS/SSA tables | Historical returns and current tax parameters |

That is the app from the outside shell down to the arrays. If you want the financial
reasoning behind the model, see [The Modeling](09-financial-modeling.md). If you want the
caveats, see [Modeling Assumptions & Limitations](11-assumptions-and-limitations.md).

**← Back to the [overview](../README.md)**
