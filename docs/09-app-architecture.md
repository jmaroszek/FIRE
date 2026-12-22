# App Architecture

FIRE has to answer one question quickly: if this plan changes, what happens across thousands of possible futures? That means running market paths, tax years, account pools, healthcare costs, Social Security, housing, and early-retirement liquidity as one connected system.

This page is about the machinery behind that answer. The app keeps the interface responsive by separating the desktop shell, the React workbench, the local API, and the Python simulation engine, then passing one complete scenario through that stack.

## The Shape of the App

FIRE is built around one object: a `Scenario`. It is the full plan in structured form: the user's profile, accounts, market assumptions, income, expenses, tax strategy, housing, healthcare, events, and simulation settings. The React app edits that scenario, the local API coordinates the request, and the Python engine turns it into results.

```mermaid
flowchart LR
    subgraph shell["Tauri desktop shell"]
        UI["React workbench<br/>forms, validation, charts"]
    end
    subgraph side["Local sidecar"]
        API["FastAPI<br/>local coordination layer"]
    end
    subgraph eng["Simulation engine"]
        E["fire_engine<br/>Python + NumPy<br/>vectorized Monte Carlo"]
    end
    UI -- "scenario" --> API
    API -- "results" --> UI
    API --> E
    E --> API
    shell -. "starts bundled engine process" .-> side
```

That separation matters. The frontend owns the user's interaction: forms, validation, charts, and exploration. The local API gives the desktop app a stable boundary to call into. The engine owns the financial model, and it is deliberately a normal Python package rather than logic tangled into the UI. That makes the hardest part of the app testable without opening a browser.

Tauri packages the whole thing as a desktop app and starts the local engine process when needed. From the user's point of view, it feels like one application. From the code's point of view, each layer has a narrow job.

The shell also looks after that process. It gives the engine a free port of its own each time, starts it again if it stops, and closes it when the app closes. The engine answers only the app's own window: requests from another website, or addressed to another host name, are refused. If a plan file cannot be read, the engine sets it aside under a new name and the app says so, and nothing is written over it. Errors go to `engine.log` in the data folder.

## The Simulation Engine

The engine runs the plan one year at a time, but it does not simulate one lifetime at a time. Each account pool is a NumPy array: taxable, traditional, Roth, HSA, cash, tax basis, conversion cohorts, taxes, shortfalls, and result series all advance together across every Monte Carlo path.

That is why the app can feel interactive. A current local benchmark for the default scenario is about 2,000 paths over 65 years in roughly 300 ms. That is fast enough that changing an input can update the projection directly, instead of making the app feel like it needs a big Calculate button.

Inside each simulated year, the engine follows the same broad order:

1. Resolve the active salary, income streams, asset allocation, and life events.
2. Take required minimum distributions and let the HSA pay eligible medical costs.
3. Price taxable gains created by withdrawals or rebalancing.
4. Solve taxes, cash flow, withdrawals, contributions, conversions, ACA subsidies, and IRMAA feedback together.
5. Apply the converged plan, grow each account pool, and record the year.

Step 4 is the hard part, and it lives in its own module, `year_solver.py`. The engine cannot calculate taxes once at the end, because the tax bill changes the cash the plan needs to withdraw, and those withdrawals change the tax bill. The engine handles that by solving the year as a fixed point: it repeats the tax, cash-flow, withdrawal, conversion, and healthcare calculations until the year settles on one consistent answer. Paths that have settled drop out, so later passes only work on the few still moving, and the finished answer is good to about a dollar.

That annual loop is also where the account rules get serious. Roth money follows the IRS ordering rules: contributions first, then seasoned conversion principal, then earnings. Each Roth conversion rung has its own five-year clock. Taxable withdrawals preserve cost basis proportionally. Changing the taxable allocation realizes long-term gains on the sold fraction. Traditional withdrawals can be capped to fill a tax bracket, and the Roth conversion ladder shares that same ordinary-income ceiling instead of pretending the room exists twice.

## The Market Model

The default market model is Historical Bootstrap, the mode described on the [Assumptions](03-assumptions.md) page. The implementation detail is how the engine generates that range: it resamples real annual stock, bond, and inflation history from Shiller's dataset, going back to 1871.

The detail that matters under the hood is how it samples. It uses a stationary block bootstrap, drawing geometric-length blocks of real history rather than isolated years. Stock returns, bond returns, and inflation are sampled together, so the model keeps the historical relationships between them. That is important because ugly retirement years often come in clusters: stocks fall, bonds may not save you, and inflation can rise at the same time.

A third view skips random sampling altogether. **In Real History** runs the plan once from every start year with enough data after it, so you can see how it would have fared if you had started in 1929 or 1966.

There is also a parametric mode with lognormal real returns and AR(1) inflation. That mode is useful when you want direct control over the mean and volatility, but the default is history-first because early retirement is so sensitive to sequence risk.

## Honest Comparisons

Every stochastic run has a seed, so the same scenario gives the same result. That is the baseline for trust. But FIRE goes a step further: when it compares choices, it tries to reuse the same market paths.

The retirement-age sweep, Monte Carlo FIRE number, max-spend search, sensitivity analysis, Roth-ladder savings, and tax-law stress tests all reuse shared paths where the question allows it. That means the difference between two lines is mostly the decision you changed, not a fresh lucky or unlucky draw from the market.

The success surface uses the same idea for speed. For one retirement age, the engine tiles the same market paths into several blocks and tests multiple spending levels in a single run. The chart still compares each spending level against the same markets, but the grid is much cheaper to compute.

The retirement-age sweep has its own shortcut. Retiring at 50 and retiring at 55 look identical until age 50, so the engine simulates those shared working years once and branches at each candidate age.

## Turning Paths Into Answers

A raw Monte Carlo result is just a pile of arrays. The useful part is turning those arrays into questions a person actually cares about.

The metrics layer is what does that. It computes the net-worth fans, success probability, Wilson confidence interval, bridge diagnostics, Roth conversion schedule, RMD schedule, lifetime tax, failure depth, age at ruin, ending estate, spending fulfillment, max drawdown, and sequence-risk views. It also powers the decision tools: earliest safe retirement age, FIRE and Coast numbers, max sustainable spending, sensitivity tornadoes, and stress tests.

The bridge metrics are a good example of why this layer exists. The headline success rate can tell you whether the plan survives, but it does not tell you *why* a plan fails. The bridge analysis separates early-retirement liquidity failures from late-life longevity failures, then sizes the liquid money needed for the first five retirement years. That is the difference between "90% success" and "this plan is fine overall, but the first decade is fragile."

## Keeping Slow Work Out of the Way

One projection is a single simulation. The charts on the Freedom tab are dozens of them each. Python runs one thread of interpreter code at a time, so doing all of that inside the server would make the main projection wait its turn.

The sidecar therefore hands the slow analyses to a small pool of worker processes (`server/analysis_pool.py`), up to six, leaving one processor core free. The two slowest, the retirement-age curve and the spending surface, are split into parts that several workers run at once. The main projection stays in the server and answers right away. When you change an input, the page cancels the requests it no longer needs, and each worker stops at its next simulation instead of finishing an answer nobody will see. Set `FIRE_WORKERS=0` to run everything in one process, which is easier to debug.

## Frontend State and Caching

The frontend follows the same idea as the rest of the docs: each tab is split into short views that answer one question, and the inputs that drive the answer live next to the chart. Only the view you have open asks for its slow charts. Underneath, a single Zustand store holds the active scenario, the latest simulation, and the on-demand analyses. Each analysis is one entry in a table (`src/analyses.ts`): which inputs it depends on, which request it sends, and where its answer goes.

The [Cash Flow](04-cash-flow.md) timeline is a pure translation in both directions (`src/timeline.ts`): a plan becomes rows of bars, and a drag becomes an edit to the plan. Nothing about it touches the screen, so its rules are tested without one. A bar tied to retirement is saved as a tie and not as an age, and the engine resolves it for every retirement age it tries.

Edits debounce the main simulation by about 250 ms. Cached results are keyed by the exact request body, and the cache key includes both the scenario schema version and a separate result-cache version. That means a chart can load instantly when the inputs have not changed, but old math cannot silently survive a model change.

Longer-running analyses use input keys and request sequence numbers. They also wait until your edits have settled for a moment before starting. If you change the plan while an old request is still running, that request is cancelled, and a late response is ignored rather than painted over the newer scenario. It is a small piece of plumbing, but it matters in a UI where the user is supposed to explore quickly.

Saved Runs use the same philosophy. A saved run is not just a name and a screenshot; it is the scenario, seed, path count, result, notes, schema version, and result-cache version frozen together. That is why the [Compare](02-compare.md) tab can treat old runs as real artifacts instead of loose memories.

## Testing and Verification

The test suite is where the app earns a lot of its trust. It covers the Python engine, the FastAPI sidecar, and the TypeScript frontend logic. The important part is not the raw test count. It is the shape of the tests: small, hand-checkable claims about the math and the state transitions.

The most important tests are not snapshots. They are small, hand-checkable claims about the math:

- Tax tests cover ordinary brackets, standard deduction, FICA, long-term capital-gain stacking, inflation-indexed brackets, and the Social Security provisional-income thresholds that are not indexed for inflation.
- Account tests cover Roth seasoning, withdrawal order, cost basis, contribution waterfalls, RMDs, HSA behavior, taxable rebalancing gains, and bracket-filled withdrawals.
- Modeling tests cover compounding, mortgage amortization, spend-down, spending guardrails, Social Security estimates, ACA and IRMAA feedback, bridge failures, and the historical bootstrap.
- Invariant tests check that disabled features are real no-ops, that conservation holds where it should, and that a Trinity-style 4% rule replication lands in the expected neighborhood.
- API and frontend tests cover validation errors, saved scenarios, saved runs, snapshots, categories, formatting, input validation, and stale-analysis handling.

Validation happens on both sides of the wire. The frontend warns about questionable inputs without getting in your way. The engine rejects inputs that make the simulation meaningless or unsafe to run, such as an impossible horizon or an allocation that does not sum to 100%, and the API returns a clean 400 instead of a mysterious crash.

Two linters look for mistakes before any test runs: `ruff check` for the Python code and `npm run lint` for the TypeScript. CI runs both, then the tests, then builds the Windows installer and drives the installed app.

## Stack Summary

| Layer | Technology | Role |
|-------|------------|------|
| Shell | Tauri + Rust | Native desktop package; starts, restarts and stops the bundled sidecar |
| Frontend | React, TypeScript, Zustand, Plotly | Editing, state, validation, and charts |
| Sidecar | FastAPI + Uvicorn | Local HTTP API and JSON persistence |
| Engine | Python, NumPy, Pydantic | Vectorized simulation, tax/account model, metrics |
| Data | Shiller 1871-2025 series, IRS/SSA tables | Historical returns and current tax parameters |

That is the app from the outside shell down to the arrays. This page covered the implementation. The final page is the exact boundary of the model: what it assumes, simplifies, and does not try to know.

**Next: [Modeling Assumptions & Limitations →](10-assumptions-and-limitations.md)**

---
<sub>Accurate as of version 1.1.</sub>
